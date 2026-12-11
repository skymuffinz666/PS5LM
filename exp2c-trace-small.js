// Exp #2c: small-load trace capture. Real-prefix cold prefill + short decode ->
// trace ~450 KB (under the manager's /api/text size cap) -> quit/flush -> fetch -> parse.
const { spawnSync } = require('child_process');
const fs = require('fs');
const MGR = 'http://192.168.1.44:8888';
const LLM = 'http://192.168.1.44:8081';
const TRACE = '/data/PS5LM/scratch/moe-trace.txt';
const LOCAL = 'bench/moe-trace-small.txt';
const enc = encodeURIComponent;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
async function jfetch(url, opts, t = 20000) {
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(t) });
  return res.text();
}
// same system prefix as bench-159 (33.5k chars ~ 9.3k tok)
const filler = Array.from({ length: 2200 }, (_, i) =>
  `Line ${i}: the quick brown fox jumps over the lazy dog while the console renders reference material for prefill measurement purposes.`).join('\n');
const SYSTEM = 'You are an expert assistant. Reference material follows.\n\n' + filler.slice(0, 33500) + '\n\nEnd of reference material. Answer user messages using your own knowledge.';

async function chat(sys, user, maxTokens) {
  const t0 = Date.now();
  const res = await fetch(`${LLM}/v1/chat/completions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: [{ role: 'system', content: sys }, { role: 'user', content: user }], max_tokens: maxTokens, temperature: 0 }),
    signal: AbortSignal.timeout(180000),
  });
  const j = await res.json();
  return { ms: Date.now() - t0, usage: j.usage || {} };
}
(async () => {
  // health gate
  for (let i = 0; i < 30; i++) {
    try { const r = await fetch(`${LLM}/health`, { signal: AbortSignal.timeout(4000) }); if (r.ok) break; } catch { await sleep(4000); }
  }
  log('load: cold prefill (9.3k tok) + 64-token decode...');
  const a = await chat(SYSTEM, 'Say ok.', 64);
  log(`prefill+decode done: ${a.ms} ms, usage:`, JSON.stringify(a.usage));

  log('graceful quit...');
  await jfetch(`${MGR}/api/text/create?path=${enc('/data/PS5LM')}&name=quit`, { method: 'POST' });
  for (let i = 0; i < 30; i++) {
    try { await fetch(`${LLM}/health`, { signal: AbortSignal.timeout(3000) }); }
    catch { break; }
    await sleep(2000);
  }
  await sleep(8000); // fclose flush

  const tf = await fetch(`${MGR}/api/text?path=${enc(TRACE)}`);
  log('trace fetch http:', tf.status);
  if (tf.ok) {
    const buf = Buffer.from(await tf.arrayBuffer());
    fs.writeFileSync(LOCAL, buf);
    log('saved:', LOCAL, buf.length, 'bytes; head:', buf.slice(0, 12).toString('hex'));
  } else {
    log('fetch body:', (await tf.text()).slice(0, 200));
  }

  // relaunch
  try { await jfetch(`${MGR}/api/delete?path=${enc('/data/PS5LM/quit')}`, { method: 'POST' }); } catch { /* ignore */ }
  await jfetch(`${MGR}/api/launch-elf`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'path=%2Fdata%2FPS5LM%2Flaunch-PPSA99575.elf' }, 30000);
  for (let i = 0; i < 60; i++) {
    await sleep(3000);
    try { const r = await fetch(`${LLM}/health`, { signal: AbortSignal.timeout(4000) }); if (r.ok) { log(`relaunched, health UP after ~${((i + 1) * 3).toFixed(0)}s`); return; } } catch { /* loading */ }
  }
  log('relaunch: health STILL DOWN after 180s');
})().catch((e) => { log('FATAL:', e.message); process.exit(1); });
