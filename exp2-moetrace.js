// Experiment #2: MoE cache hit-rate measurement.
// 1) env.txt += LLAMA_MOE_CACHE_TRACE=/data/PS5LM/scratch/moe-trace.bin
// 2) restart, run bench-159 full (cold prefill + cached repeat + decode)
// 3) graceful quit -> log_stats() prints hit rates to llama.log
// 4) relaunch prod, print the stats lines.
const { spawnSync } = require('child_process');
const MGR = 'http://192.168.1.44:8888';
const LLM = 'http://192.168.1.44:8081';
const P_ENV = '/data/PS5LM/env.txt';
const TRACE = '/data/PS5LM/scratch/moe-trace.bin';
const enc = encodeURIComponent;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

async function jfetch(url, opts, timeoutMs = 20000) {
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(timeoutMs) });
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
    try { const r = await fetch(`${LLM}/health`, { signal: AbortSignal.timeout(4000) }); if (r.ok) { log(`health UP after ${((Date.now() - t0) / 1000).toFixed(0)}s`); return true; } } catch { /* loading */ }
  }
  log('health STILL DOWN after 270s');
  return false;
}

(async () => {
  // 1) env push
  const cur = await mgrGetText(P_ENV);
  log('env.txt current:', JSON.stringify(cur.content), 'version:', cur.version);
  const lines = cur.content.split('\n').filter((l) => l.trim() && !l.startsWith('#'));
  if (!lines.some((l) => l.startsWith('LLAMA_MOE_CACHE_TRACE='))) {
    lines.push(`LLAMA_MOE_CACHE_TRACE=${TRACE}`);
  }
  await mgrSaveText(P_ENV, lines.join('\n') + '\n', cur.version);
  log('env pushed:', lines.join(' | '));

  // 2) restart + load
  if (!(await restart())) process.exit(2);
  log('running bench-159 full (this takes ~8 min)...');
  const b = spawnSync('node', ['bench-159.js', 'moetrace', 'full'], { encoding: 'utf8', timeout: 20 * 60 * 1000 });
  log('bench exit:', b.status);
  const tail = (b.stdout || '').split('\n').slice(-12).join('\n');
  log('bench tail:\n' + tail);

  // 3) graceful quit -> stats land in llama.log
  await jfetch(`${MGR}/api/text/create?path=${enc('/data/PS5LM')}&name=quit`, { method: 'POST' });
  for (let i = 0; i < 30; i++) {
    try { await fetch(`${LLM}/health`, { signal: AbortSignal.timeout(3000) }); }
    catch { break; }
    await sleep(2000);
  }
  await sleep(6000); // let destructors flush
  const ll = await mgrGetText('/data/PS5LM/llama.log');
  const stats = ll.content.split('\n').filter((l) => l.includes('llama_moe_cache'));
  log('=== llama_moe_cache stats lines ===');
  stats.forEach((l) => log(l.slice(0, 200)));
  if (!stats.length) log('(no stats lines — check llama.log verbosity)');

  // 4) relaunch prod
  try { await jfetch(`${MGR}/api/delete?path=${enc('/data/PS5LM/quit')}`, { method: 'POST' }); } catch { /* ignore */ }
  await restart();
  log('done');
})().catch((e) => { log('FATAL:', e.message); process.exit(1); });
