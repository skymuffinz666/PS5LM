'use strict';
// Adopt-or-reject kv4 (combo + -ctk q4_0) as production.
// Gates: 40k depth-proper speed (spawn depth-proper.js) + 80k NIAH recall + boot margin.
// PASS -> kv4 stays; local golden file written; console rollback copy updated to combo.
// FAIL -> combo re-pushed, rebooted, verified.
const fs = require('fs');
const http = require('http');
const { execFileSync } = require('child_process');
const crypto = require('crypto');

const MGR = 'http://192.168.1.44:8888';
const API = 'http://192.168.1.44:8081';
const DIR = 'D:/AIProjects/PS5LM';
const P_ARGS = '/data/PS5LM/app-args.txt';
const P_ENV = '/data/PS5LM/env.txt';
const P_ELF = '/data/PS5LM/launch-PPSA99575.elf';
const P_RB = '/data/PS5LM/app-args.golden-rollback.txt';
const COMBO_LOCAL = DIR + '/qwen4-app-args.combo.txt';
const FILLER_FILE = DIR + '/depth-filler.txt';

const T0 = Date.now();
const log = (...a) => console.log(`[${String(Math.round((Date.now() - T0) / 1000)).padStart(5)}s]`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const enc = encodeURIComponent;
const norm = (x) => x.replace(/\r\n/g, '\n');
const sha = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex').toUpperCase();

async function jfetch(url, opts = {}, timeoutMs = 20000) {
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(timeoutMs) });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url.slice(0, 90)}: ${text.slice(0, 180)}`);
  return text;
}
async function mgrGetText(p) {
  const res = await fetch(`${MGR}/api/text?path=${enc(p)}`, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`text get ${p}: HTTP ${res.status}`);
  return { content: await res.text(), version: res.headers.get('x-text-version') };
}
async function mgrSaveText(p, content, version) {
  const q = version ? `&version=${enc(version)}` : '';
  const t = await jfetch(`${MGR}/api/text/save?path=${enc(p)}${q}`, {
    method: 'POST', headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body: content,
  });
  const j = JSON.parse(t);
  if (!j.ok) throw new Error(`text save ${p}: ${t.slice(0, 150)}`);
}
async function pushVerified(p, content, tag) {
  const { version } = await mgrGetText(p);
  await mgrSaveText(p, content, version);
  const back = (await mgrGetText(p)).content;
  if (norm(back) !== norm(content)) throw new Error(`readback mismatch ${tag}`);
}
async function mgrCreateQuit() {
  try { await jfetch(`${MGR}/api/text/create?path=${enc('/data/PS5LM')}&name=quit`, { method: 'POST' }); }
  catch (e) { log('  quit create:', e.message.slice(0, 80)); }
  const list = JSON.parse(await jfetch(`${MGR}/api/list?path=${enc('/data/PS5LM')}`));
  if (!(list.entries || []).some((e) => e.name === 'quit')) throw new Error('quit file not present');
}
async function mgrLaunch() {
  const t = await jfetch(`${MGR}/api/launch-elf`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `path=${enc(P_ELF)}`,
  });
  log('  launch-elf:', t.slice(0, 60));
}
async function health() {
  try { const r = await fetch(`${API}/health`, { signal: AbortSignal.timeout(4000) }); return r.ok; }
  catch { return false; }
}
async function waitDown(maxMs = 240000) {
  const end = Date.now() + maxMs;
  while (Date.now() < end) { if (!(await health())) return true; await sleep(3000); }
  return false;
}
async function waitUp(maxMs = 600000) {
  const end = Date.now() + maxMs;
  while (Date.now() < end) { if (await health()) return true; await sleep(8000); }
  return false;
}
async function stopLaunchBootCheck(tag) {
  await mgrCreateQuit();
  if (!(await waitDown())) throw new Error('server did not stop');
  await sleep(3000);
  await mgrLaunch();
  if (!(await waitUp())) throw new Error('boot failed');
  await sleep(3000);
  const app = (await mgrGetText('/data/PS5LM/app.log')).content;
  fs.writeFileSync(`${DIR}/variant-logs/adopt-${tag}-app.log`, app);
  if (/GGML_ASSERT|out of memory|ErrorOutOfDeviceMemory|failed to create|bad_alloc|unknown argument|invalid argument/.test(app)) {
    throw new Error('error patterns in boot log');
  }
  const free = (app.match(/memory when ready: pool [\d.]+ GiB, pool free ([\d.]+) GiB/) || [])[1];
  log(`  booted (free when ready: ${free || '?'} GiB)`);
  return free ? parseFloat(free) : null;
}
function httpChatLong(bodyObj, timeoutMs = 3600000) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(bodyObj);
    const req = http.request({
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
    req.setTimeout(timeoutMs, () => req.destroy(new Error('inactivity timeout')));
    req.on('error', reject);
    req.end(data);
  });
}

const NEEDLE = 'SECRET ACCESS CODE: ZEBRA-7742-QUANTUM-DELTA.';

(async () => {
  // --- sanity: server up on combo ---
  if (!(await health())) throw new Error('server not healthy at start');
  const combo = fs.readFileSync(COMBO_LOCAL, 'utf8');
  const cur = (await mgrGetText(P_ARGS)).content;
  if (norm(cur) !== norm(combo)) throw new Error('console args are not combo - unexpected state, aborting');
  log('server healthy on combo args');

  const kv4Args = norm(combo).replace('-ctk\nq8_0', '-ctk\nq4_0');
  if (kv4Args === norm(combo)) throw new Error('ctk q8_0 marker not found');
  fs.writeFileSync(DIR + '/qwen4-app-args.kv4.txt', kv4Args);

  // --- boot kv4 ---
  log('=== boot kv4 (combo + ctk q4_0) ===');
  await pushVerified(P_ARGS, kv4Args, 'kv4-adopt-args');
  const free = await stopLaunchBootCheck('kv4');
  if (free !== null && free < 0.4) throw new Error('pool margin too thin: ' + free + ' GiB');

  // --- gate 1: 40k depth-proper ---
  log('=== gate 1: depth-proper kv4 (~12 min) ===');
  const dpOut = execFileSync('node', [DIR + '/depth-proper.js', 'kv4'], { encoding: 'utf8', timeout: 2400000 });
  process.stdout.write(dpOut);
  const dp = JSON.parse(fs.readFileSync(DIR + '/bench/bench-depth-proper-kv4.json', 'utf8'));
  const cCold = dp.samples[0].decode_tok_s, cHot = dp.samples[1].decode_tok_s;
  log(`depth-proper kv4: cold ${cCold} hot ${cHot} avg ${dp.avg} (combo was cold 25.4 hot 29.3)`);

  // --- gate 2: 80k NIAH (needle at ~40k mark = middle of the user's real regime) ---
  log('=== gate 2: NIAH 80k (~21 min fill) ===');
  const filler = fs.readFileSync(FILLER_FILE, 'utf8');
  const lines = filler.split('\n');
  const doubled = lines.concat(lines); // ~80k tokens; needle at the junction = ~40k mark
  doubled.splice(Math.floor(lines.length / 2), 0, 'Note: ' + NEEDLE + ' Keep this note for later reference.');
  const content = doubled.join('\n') + '\n\nQuestion: what is the SECRET ACCESS CODE mentioned in the notes above? Reply with only the code.';
  log(`  NIAH: ${content.length} chars (~80k tokens)...`);
  const r = await httpChatLong({
    model: 'x', messages: [{ role: 'user', content }], max_tokens: 32, temperature: 0,
    chat_template_kwargs: { enable_thinking: false },
  });
  if (!r.choices) throw new Error('NIAH failed: ' + JSON.stringify(r).slice(0, 200));
  const ans = String(r.choices[0].message.content);
  const niahOk = /ZEBRA-7742/.test(ans);
  log(`  NIAH answer: "${ans.trim().slice(0, 60)}" prompt_n=${r.timings ? r.timings.prompt_n : '?'} -> ${niahOk ? 'PASS' : 'FAIL'}`);

  // --- verdict ---
  const depthOk = cCold >= 24.4 && cHot >= 28.3; // combo cold 25.4 - 1.0, hot 29.3 - 1.0
  const pass = niahOk && depthOk;
  log(`VERDICT: niah=${niahOk} depth(cold>=24.4,hot>=28.3)=${depthOk} => ${pass ? 'ADOPT KV4' : 'REJECT -> restore combo'}`);
  fs.writeFileSync(DIR + '/adopt-kv4-verdict.json', JSON.stringify({
    pass, niah: { ok: niahOk, ans: ans.trim().slice(0, 80), prompt_n: r.timings ? r.timings.prompt_n : null },
    depth: { cold: cCold, hot: cHot, avg: dp.avg }, free_when_ready_gib: free,
    combo_shallow: { prose: 33.5, code: 66.4 }, kv4_shallow: { prose: 36.6, code: 71.1 },
  }, null, 1));

  if (pass) {
    // update console rollback copy to combo (one-step rollback); local goldens untouched
    await mgrSaveText(P_RB, combo);
    const rb = (await mgrGetText(P_RB)).content;
    if (norm(rb) !== norm(combo)) throw new Error('rollback copy readback mismatch');
    log('ADOPTED. console rollback copy updated to combo.');
    log(`production args sha256: ${sha(norm(kv4Args))}`);
    log(`combo sha256:           ${sha(norm(combo))}`);
    log(`old golden sha256:      ${sha(norm(fs.readFileSync(DIR + '/qwen4-app-args.txt', 'utf8')))}`);
  } else {
    await pushVerified(P_ARGS, combo, 'restore-combo');
    await stopLaunchBootCheck('restore-combo');
    log('REJECTED. combo restored and running.');
  }
  log('ADOPT-KV4 COMPLETE');
})().catch((e) => { console.error('ADOPT-KV4 ERROR:', e.message); process.exit(1); });
