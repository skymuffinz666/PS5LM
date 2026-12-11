// Exp #2 capture v3: env trace -> .txt path, restart, bench, quit, FETCH trace, relaunch.
const { spawnSync } = require('child_process');
const fs = require('fs');
const MGR = 'http://192.168.1.44:8888';
const LLM = 'http://192.168.1.44:8081';
const P_ENV = '/data/PS5LM/env.txt';
const TRACE = '/data/PS5LM/scratch/moe-trace.txt';
const LOCAL = 'bench/moe-trace.txt';
const enc = encodeURIComponent;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
async function jfetch(url, opts, t = 20000) {
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(t) });
  return res.text();
}
async function mgrGetText(p) {
  const res = await fetch(`${MGR}/api/text?path=${enc(p)}`, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`text get: HTTP ${res.status}`);
  return { content: await res.text(), version: res.headers.get('x-text-version') };
}
async function mgrSaveText(p, content, version) {
  const q = version ? `&version=${enc(version)}` : '';
  const t = await jfetch(`${MGR}/api/text/save?path=${enc(p)}${q}`, {
    method: 'POST', headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body: content,
  });
  const j = JSON.parse(t);
  if (!j.ok) throw new Error(`text save: ${t.slice(0, 150)}`);
}
async function listDir(p) {
  const t = await jfetch(`${MGR}/api/list?path=${enc(p)}`);
  try { return JSON.parse(t); } catch { return { raw: t.slice(0, 200) }; }
}
async function restart() {
  await jfetch(`${MGR}/api/text/create?path=${enc('/data/PS5LM')}&name=quit`, { method: 'POST' });
  let down = false;
  for (let i = 0; i < 30; i++) {
    try { await fetch(`${LLM}/health`, { signal: AbortSignal.timeout(3000) }); }
    catch { down = true; break; }
    await sleep(2000);
  }
  log('server down:', down);
  await sleep(3000);
  try { await jfetch(`${MGR}/api/delete?path=${enc('/data/PS5LM/quit')}`, { method: 'POST' }); } catch { /* ignore */ }
  const t0 = Date.now();
  await jfetch(`${MGR}/api/launch-elf`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'path=%2Fdata%2FPS5LM%2Flaunch-PPSA99575.elf' }, 30000);
  for (let i = 0; i < 90; i++) {
    await sleep(3000);
    try { const r = await fetch(`${LLM}/health`, { signal: AbortSignal.timeout(4000) }); if (r.ok) { log(`health UP after ~${((Date.now() - t0) / 1000).toFixed(0)}s`); return true; } } catch { /* loading */ }
  }
  log('health STILL DOWN after 270s');
  return false;
}
(async () => {
  // 1) env: point trace at .txt (extension hypothesis for the manager's binary rejection)
  const cur = await mgrGetText(P_ENV);
  const lines = cur.content.split('\n').filter((l) => l.trim() && !l.startsWith('#'));
  const ti = lines.findIndex((l) => l.startsWith('LLAMA_MOE_CACHE_TRACE='));
  if (ti >= 0) lines[ti] = `LLAMA_MOE_CACHE_TRACE=${TRACE}`;
  else lines.push(`LLAMA_MOE_CACHE_TRACE=${TRACE}`);
  await mgrSaveText(P_ENV, lines.join('\n') + '\n', cur.version);
  log('env pushed:', lines.join(' | '));

  // 2) restart (trace opens at cache construction = boot)
  if (!(await restart())) process.exit(2);

  // 3) load
  log('running bench-159 full (~1 min)...');
  const b = spawnSync('node', ['bench-159.js', 'moetrace3', 'full'], { encoding: 'utf8', timeout: 10 * 60 * 1000 });
  log('bench exit:', b.status, (b.stdout || '').split('\n').slice(-3).join(' | '));

  // 4) graceful quit -> fclose flushes trace
  log('graceful quit...');
  await jfetch(`${MGR}/api/text/create?path=${enc('/data/PS5LM')}&name=quit`, { method: 'POST' });
  for (let i = 0; i < 30; i++) {
    try { await fetch(`${LLM}/health`, { signal: AbortSignal.timeout(3000) }); }
    catch { break; }
    await sleep(2000);
  }
  await sleep(8000);

  const l = await listDir('/data/PS5LM/scratch');
  const tr = (l.entries || []).find((e) => e.name === 'moe-trace.txt');
  log('trace after quit: size =', tr ? tr.size : 'MISSING');

  // 5) FETCH the trace (the whole point) + stats
  const tf = await fetch(`${MGR}/api/text?path=${enc(TRACE)}`);
  log('trace fetch http:', tf.status);
  if (tf.ok) {
    const buf = Buffer.from(await tf.arrayBuffer());
    fs.writeFileSync(LOCAL, buf);
    log('saved local:', LOCAL, buf.length, 'bytes; head:', buf.slice(0, 8).toString('hex'));
  } else {
    log('fetch body:', (await tf.text()).slice(0, 200));
  }
  const ll = await mgrGetText('/data/PS5LM/llama.log');
  const stats = ll.content.split('\n').filter((x) => x.includes('llama_moe_cache'));
  log('=== stats lines ===');
  stats.forEach((x) => log(x.slice(0, 220)));
  if (!stats.length) log('(no stats lines)');

  // 6) relaunch
  try { await jfetch(`${MGR}/api/delete?path=${enc('/data/PS5LM/quit')}`, { method: 'POST' }); } catch { /* ignore */ }
  await restart();
  log('done');
})().catch((e) => { log('FATAL:', e.message); process.exit(1); });
