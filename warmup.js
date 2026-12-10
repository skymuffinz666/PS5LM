'use strict';
// Warmup probe (2026-12-10, findings §14.3): run right after a boot/restart.
// The first post-boot request pays ~8 s extra (cold expert-cache streaming);
// this shifts that cost off the first real conversation. Sends one moderate
// prompt and logs the timing. Usage: node warmup.js [waitTimeoutSec]
const API = `http://${process.env.PS5LM_HOST || '192.168.1.44'}:8081`; // host centralized in config/ps5lm-config.ps1 (PS5LM_HOST env override)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PROMPT = 'Explain in detail how NVMe solid-state drives work: NAND flash cells, pages and blocks, wear leveling, garbage collection, and error correction. Be thorough and technical.';

(async () => {
  const waitSec = parseInt(process.argv[2] || '180', 10);
  const end = Date.now() + waitSec * 1000;
  let up = false;
  while (Date.now() < end) {
    try { const r = await fetch(`${API}/health`, { signal: AbortSignal.timeout(4000) }); if (r.ok) { up = true; break; } } catch {}
    await sleep(5000);
  }
  if (!up) { console.error('server not healthy within wait window - aborting'); process.exit(1); }
  await sleep(3000);
  const w0 = Date.now();
  const r = await fetch(`${API}/v1/chat/completions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'x', messages: [{ role: 'user', content: PROMPT }], max_tokens: 64, temperature: 0, chat_template_kwargs: { enable_thinking: false } }),
    signal: AbortSignal.timeout(300000),
  });
  const j = await r.json();
  const wall = ((Date.now() - w0) / 1000).toFixed(1);
  const t = j.timings || {};
  console.log(`warmup done in ${wall}s (prefill ${t.prompt_n} tok @ ${t.prompt_per_second ? t.prompt_per_second.toFixed(0) : '-'} tok/s, ${t.predicted_n} tok generated). First real request should now be warm.`);
})().catch((e) => { console.error('FATAL', e.message); process.exit(1); });
