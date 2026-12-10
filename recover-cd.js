'use strict';
// recover-cd: restart-recovery test for --cache-disk (patch 0020, disk-only prompt cache).
// Sends the SAME 40k filler + essay request depth-proper.js sent (byte-identical body),
// restarts the app cleanly, re-sends, and measures whether the server restores state
// from SSD instead of re-prefilling ~40k tokens (~10 min at combo prefill rates).
// Usage: node recover-cd.js <label>
const fs = require('fs');
const http = require('http');

const API = 'http://192.168.1.44:8081';
const MGR = 'http://192.168.1.44:8888';
const DIR = 'D:/AIProjects/PS5LM';
const FILLER_FILE = DIR + '/depth-filler.txt';
const label = process.argv[2] || 'x';
const T0 = Date.now();
const log = (...a) => console.log(`[${String(Math.round((Date.now() - T0) / 1000)).padStart(5)}s]`, ...a);

// MUST match depth-proper.js exactly (ESSAY + body construction) for state match on restore
const ESSAY = 'Ignore the words above entirely - they are placeholder data. Using your own knowledge, write a detailed technical essay of at least 350 words about how NVMe solid-state drives work: NAND flash cells, pages and blocks, wear leveling, garbage collection, and error correction. Be thorough.';

function req(method, url, headers, body, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const r = http.request({
      host: u.hostname, port: u.port, path: u.pathname + u.search, method,
      headers: headers || {},
    }, (res) => {
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { buf += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: buf }));
    });
    r.setTimeout(timeoutMs, () => r.destroy(new Error('timeout ' + method + ' ' + url)));
    r.on('error', reject);
    if (body) r.write(body);
    r.end();
  });
}

function httpChatLong(bodyObj, timeoutMs = 2700000) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(bodyObj);
    const r = http.request({
      host: '192.168.1.44', port: 8081, path: '/v1/chat/completions', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) },
    }, (res) => {
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { buf += c; });
      res.on('end', () => {
        try { resolve(JSON.parse(buf)); } catch (e) { reject(new Error('bad JSON: ' + buf.slice(0, 200))); }
      });
    });
    r.setTimeout(timeoutMs, () => r.destroy(new Error('inactivity timeout')));
    r.on('error', reject);
    r.end(data);
  });
}

async function listDir(p) {
  const r = await req('GET', `${MGR}/api/list?path=${encodeURIComponent(p)}`);
  if (r.status !== 200) throw new Error('list failed ' + r.status);
  return JSON.parse(r.body).entries || [];
}
async function health() {
  try { const r = await req('GET', `${API}/health`, null, null, 5000); return r.status; } catch { return 0; }
}

async function poll(fn, deadlineMs, what) {
  const end = Date.now() + deadlineMs;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 5000));
  }
  throw new Error('poll timeout: ' + what);
}

function sampleOf(r, tag, wallMs) {
  const t = r.timings || {};
  return {
    sample: tag, wall_s: +(wallMs / 1000).toFixed(1),
    prompt_n: t.prompt_n,
    prefill_tok_s: t.prompt_per_second ? +t.prompt_per_second.toFixed(1) : null,
    decode_tok_s: t.predicted_per_second ? +t.predicted_per_second.toFixed(1) : null,
    decoded_n: t.predicted_n,
    cached_tokens: r.usage ? r.usage.prompt_tokens_details.cached_tokens : undefined,
    content_head: r.choices && r.choices[0] ? String(r.choices[0].message.content).slice(0, 40) : null,
  };
}

(async () => {
  const filler = fs.readFileSync(FILLER_FILE, 'utf8');
  const content = filler + '\n\n' + ESSAY;
  const body = {
    model: 'x', messages: [{ role: 'user', content }], max_tokens: 512, temperature: 0,
    chat_template_kwargs: { enable_thinking: false },
  };

  // --- pre-restart evidence ---
  if ((await health()) !== 200) throw new Error('server not healthy before restart - aborting');
  const before = await listDir('/data/PS5LM/cache/prompts');
  log('cache dir BEFORE restart:', JSON.stringify(before.map((e) => ({ name: e.name, size: e.size, mtime: e.mtime }))));
  const beforeTotal = before.reduce((a, e) => a + (e.size || 0), 0);

  // --- clean restart ---
  log('creating quit file...');
  const q = await req('POST', `${MGR}/api/text/create?path=${encodeURIComponent('/data/PS5LM')}&name=quit`);
  if (!q.body.includes('"ok":true')) throw new Error('quit create failed: ' + q.body);
  await poll(async () => (await health()) !== 200, 180000, 'server down');
  log('server down; launching...');
  const l = await req('POST', `${MGR}/api/launch-elf`, { 'Content-Type': 'application/x-www-form-urlencoded' },
    'path=' + encodeURIComponent('/data/PS5LM/launch-PPSA99575.elf'));
  if (!l.body.includes('"ok":true')) throw new Error('launch failed: ' + l.body);
  await poll(async () => (await health()) === 200, 480000, 'server healthy after restart');
  await new Promise((r) => setTimeout(r, 5000));
  log('server healthy again after restart');

  // --- post-restart evidence + the decisive request ---
  const after = await listDir('/data/PS5LM/cache/prompts');
  log('cache dir AFTER restart (pre-request):', JSON.stringify(after.map((e) => ({ name: e.name, size: e.size }))));

  let t = Date.now();
  const r1 = await httpChatLong(body);
  const s1 = sampleOf(r1, 'post-restart', Date.now() - t);
  log(`post-restart: wall=${s1.wall_s}s prompt_n=${s1.prompt_n} prefill=${s1.prefill_tok_s} tok/s decode=${s1.decode_tok_s} tok/s cached=${s1.cached_tokens} | "${s1.content_head}"`);

  t = Date.now();
  const r2 = await httpChatLong(body);
  const s2 = sampleOf(r2, 'repeat-hot', Date.now() - t);
  log(`repeat-hot: wall=${s2.wall_s}s prompt_n=${s2.prompt_n} prefill=${s2.prefill_tok_s} tok/s decode=${s2.decode_tok_s} tok/s | "${s2.content_head}"`);

  const after2 = await listDir('/data/PS5LM/cache/prompts');
  const afterTotal = after2.reduce((a, e) => a + (e.size || 0), 0);

  const out = {
    label, before, beforeTotal, after, afterTotal,
    samples: [s1, s2],
    baseline_combo: { cold_prefill_tok_s: 64.4, cold_decode_tok_s: 25.4, hot_decode_tok_s: 29.3, cold_prompt_n: 40030 },
  };
  fs.writeFileSync(`${DIR}/bench/bench-recover-${label}.json`, JSON.stringify(out, null, 1));
  log(`wrote bench-recover-${label}.json`);
  log(beforeTotal === 0
    ? 'NOTE: no state files were on disk before restart - restore cannot be expected; check save path'
    : `disk state before restart: ${(beforeTotal / 1048576).toFixed(1)} MiB across ${before.length} file(s)`);
})().catch((e) => { console.error('RECOVER-CD FAILED:', e.message); process.exit(1); });
