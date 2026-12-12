'use strict';
// Fetch the device's llama.log (trace session) via the manager's text API and save it.
const fs = require('fs');
const MGR = 'http://192.168.1.44:8888';
const enc = encodeURIComponent;
(async () => {
  const res = await fetch(`${MGR}/api/text?path=${enc('/data/PS5LM/llama.log')}`, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) { console.log('HTTP', res.status, (await res.text()).slice(0, 200)); process.exit(1); }
  const t = await res.text();
  fs.writeFileSync('D:/AIProjects/PS5LM/bench/cold-prefill-trace-session-llama.log', t);
  const lines = t.split('\n');
  console.log('llama.log lines:', lines.length, 'bytes:', t.length);
  // grep moe/cache/shadow/APR lines
  const pat = /moe|MoE|cache|shadow|APR|apr|slots|direct-VRAM|staging/i;
  const hits = lines.map((l, i) => [i, l]).filter(([, l]) => pat.test(l));
  console.log('--- moe/cache-related lines:', hits.length, '---');
  for (const [i, l] of hits.slice(0, 80)) console.log(`${i}: ${l.slice(0, 220)}`);
})().catch((e) => { console.error('FATAL:', e.message); process.exit(1); });
