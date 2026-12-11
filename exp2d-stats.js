// Exp #2d: load -> graceful quit -> FETCH llama.log stats lines BEFORE relaunch.
const fs = require('fs');
const MGR = 'http://192.168.1.44:8888';
const LLM = 'http://192.168.1.44:8081';
const enc = encodeURIComponent;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
async function jfetch(url, opts, t = 20000) {
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(t) });
  return res.text();
}
const filler = Array.from({ length: 2200 }, (_, i) =>
  `Line ${i}: the quick brown fox jumps over the lazy dog while the console renders reference material for prefill measurement purposes.`).join('\n');
const SYSTEM = 'You are an expert assistant. Reference material follows.\n\n' + filler.slice(0, 33500) + '\n\nEnd of reference material. Answer user messages using your own knowledge.';

async function chatRetry(sys, user, maxTokens) {
  for (let i = 0; i < 20; i++) {
    const t0 = Date.now();
    try {
      const res = await fetch(`${LLM}/v1/chat/completions`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: [{ role: 'system', content: sys }, { role: 'user', content: user }], max_tokens: maxTokens, temperature: 0 }),
        signal: AbortSignal.timeout(180000),
      });
      const j = await res.json();
      if (res.ok && j.usage) return { ms: Date.now() - t0, usage: j.usage };
      log(`chat attempt ${i}: http ${res.status} ${JSON.stringify(j).slice(0, 120)}`);
    } catch (e) { log(`chat attempt ${i}: ${e.message}`); }
    await sleep(4000);
  }
  throw new Error('chat never succeeded');
}
(async () => {
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch(`${LLM}/health`, { signal: AbortSignal.timeout(4000) }); if (r.ok) break; } catch { await sleep(4000); }
  }
  log('load: cold prefill (9.3k tok) + 64-token decode...');
  const a = await chatRetry(SYSTEM, 'Say ok.', 64);
  log(`load done: ${a.ms} ms, usage:`, JSON.stringify(a.usage));

  log('graceful quit (stats print at shutdown)...');
  await jfetch(`${MGR}/api/text/create?path=${enc('/data/PS5LM')}&name=quit`, { method: 'POST' });
  for (let i = 0; i < 30; i++) {
    try { await fetch(`${LLM}/health`, { signal: AbortSignal.timeout(3000) }); }
    catch { break; }
    await sleep(2000);
  }
  await sleep(6000);

  // FETCH llama.log BEFORE relaunch truncates it; poll until the shutdown
  // destructor's log_stats lines land (teardown can take >10 s).
  let body = '';
  let stats = [];
  for (let i = 0; i < 10; i++) {
    const res = await fetch(`${MGR}/api/text?path=${enc('/data/PS5LM/llama.log')}`);
    body = await res.text();
    stats = body.split('\n').filter((x) => x.includes('llama_moe_cache') && (x.includes('hit rate') || x.includes('ubatch')));
    if (stats.length) break;
    await sleep(5000);
  }
  fs.writeFileSync('bench/llama-log-stats.txt', body);
  // also fetch the direct stats file (LLAMA_MOE_CACHE_STATS) if it exists
  try {
    const sr = await fetch(`${MGR}/api/text?path=${enc('/data/PS5LM/scratch/moe-stats.txt')}`);
    if (sr.ok) {
      const st = await sr.text();
      fs.writeFileSync('bench/moe-stats.txt', st);
      log('=== moe-stats.txt ===');
      st.split('\n').forEach((x) => x.trim() && log(x.trim().slice(0, 240)));
    } else { log('moe-stats.txt fetch:', sr.status); }
  } catch (e) { log('moe-stats fetch failed:', e.message); }
  log('=== llama_moe_cache stats lines ===');
  stats.forEach((x) => log(x.trim().slice(0, 240)));
  if (!stats.length) log('(none — log tail:)');
  if (!stats.length) body.split('\n').slice(-12).forEach((x) => log(x.trim().slice(0, 160)));

  // relaunch
  try { await jfetch(`${MGR}/api/delete?path=${enc('/data/PS5LM/quit')}`, { method: 'POST' }); } catch { /* ignore */ }
  await jfetch(`${MGR}/api/launch-elf`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'path=%2Fdata%2FPS5LM%2Flaunch-PPSA99575.elf' }, 30000);
  for (let i = 0; i < 60; i++) {
    await sleep(3000);
    try { const r = await fetch(`${LLM}/health`, { signal: AbortSignal.timeout(4000) }); if (r.ok) { log(`relaunched, health UP after ~${((i + 1) * 3).toFixed(0)}s`); return; } } catch { /* loading */ }
  }
  log('relaunch: health STILL DOWN after 180s');
})().catch((e) => { log('FATAL:', e.message); process.exit(1); });
