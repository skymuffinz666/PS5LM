// Fetch the MoE trace from the device via POST /tools (read_file, x-resp-type: base64),
// decode to bench/moe-cold-trace.bin, print size + first bytes sanity.
const fs = require('fs');
const API = 'http://192.168.1.44:8081';
const TRACE = '/data/PS5LM/scratch/moe-cold-trace.bin';
(async () => {
  const res = await fetch(`${API}/tools`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-resp-type': 'base64' },
    body: JSON.stringify({ tool: 'read_file', params: { path: TRACE } }),
    signal: AbortSignal.timeout(120000),
  });
  const text = await res.text();
  console.log('HTTP', res.status, 'body bytes', text.length);
  let j;
  try { j = JSON.parse(text); } catch (e) { console.log('non-json head:', text.slice(0, 300)); process.exit(1); }
  // find the base64 payload wherever it lives
  let b64 = null, size = null;
  const walk = (o) => {
    if (!o || typeof o !== 'object') return;
    if (typeof o.base64 === 'string' && o.base64.length > 100) { b64 = o.base64; size = o.size_bytes; }
    for (const v of Object.values(o)) walk(v);
  };
  walk(j);
  if (!b64) { console.log('no base64 found; keys:', Object.keys(j)); console.log(text.slice(0, 400)); process.exit(1); }
  const buf = Buffer.from(b64, 'base64');
  console.log('decoded', buf.length, 'bytes (size_bytes field:', size, ')');
  console.log('magic:', buf.slice(0, 4).toString('ascii'), '(expect MCT1)');
  fs.writeFileSync('D:/AIProjects/PS5LM/bench/moe-cold-trace.bin', buf);
  console.log('saved bench/moe-cold-trace.bin');
})().catch((e) => { console.error('FATAL:', e.message); process.exit(1); });
