'use strict';
// Finale: depth-validate the combined ngram-winner config vs golden production args.
// Phases:
//   0. sanity: ng-campaign regression passed; console args == local golden
//   1. golden depth bench (~40k context fill + cached repeats)
//   2. push combo args (winners from ng-results.csv), restart, shallow bench
//   3. combo depth bench
//   4. combo regression (391/toolcall/vision)
//   5. verdict: install combo as production (with rollback copy) or restore golden
// Usage: node final-combo.js
const fs = require('fs');
const crypto = require('crypto');
const http = require('http');

const MGR = 'http://192.168.1.44:8888';
const API = 'http://192.168.1.44:8081';
const DIR = 'D:/AIProjects/PS5LM';
const GOLDEN_LOCAL = DIR + '/qwen4-app-args.txt';
const CSV = DIR + '/combo-results.csv';

const T0 = Date.now();
const log = (...a) => console.log(`[${String(Math.round((Date.now() - T0) / 1000)).padStart(5)}s]`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const enc = encodeURIComponent;
const norm = (x) => x.replace(/\r\n/g, '\n');
const sha = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex').toUpperCase();

// ---------------- HTTP / manager ----------------
async function jfetch(url, opts = {}, timeoutMs = 20000) {
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(timeoutMs) });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url.slice(0, 90)}: ${text.slice(0, 180)}`);
  return text;
}
async function jjson(url, opts, timeoutMs) { return JSON.parse(await jfetch(url, opts, timeoutMs)); }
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
async function mgrCreateQuit() {
  try { await jfetch(`${MGR}/api/text/create?path=${enc('/data/PS5LM')}&name=quit`, { method: 'POST' }); }
  catch (e) { log('  quit create:', e.message.slice(0, 100)); }
  const list = await jjson(`${MGR}/api/list?path=${enc('/data/PS5LM')}`);
  if (!(list.entries || []).some((e) => e.name === 'quit')) throw new Error('quit file not present after create');
}
async function mgrLaunch() {
  const t = await jfetch(`${MGR}/api/launch-elf`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `path=${enc('/data/PS5LM/launch-PPSA99575.elf')}`,
  });
  log('  launch-elf:', t.slice(0, 80));
}

// ---------------- server ----------------
async function health() {
  try { const r = await fetch(`${API}/health`, { signal: AbortSignal.timeout(4000) }); return r.ok; }
  catch { return false; }
}
async function waitUp(maxMs = 600000) {
  const end = Date.now() + maxMs;
  while (Date.now() < end) { if (await health()) return true; await sleep(8000); }
  return false;
}
async function metrics() {
  const t = await jfetch(`${API}/metrics`, {}, 15000);
  const m = {};
  for (const line of t.split('\n')) { const mt = line.match(/^llamacpp:(\S+)\s+(\S+)/); if (mt) m[mt[1]] = parseFloat(mt[2]); }
  return m;
}
const SPEC_KEYS = ['spec_decode_num_draft_tokens_total', 'spec_decode_num_accepted_tokens_total', 'spec_decode_num_drafts_total'];
function dMetrics(a, b) { const o = {}; for (const k of SPEC_KEYS) o[k] = (b[k] || 0) - (a[k] || 0); return o; }
const pct = (acc, dr) => (dr ? +(100 * acc / dr).toFixed(1) : null);
async function chat(body, timeoutMs = 600000) {
  return jjson(`${API}/v1/chat/completions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }, timeoutMs);
}
// node:http has no undici-style headers timeout; needed for the ~10-min depth fill
// where the server sends no response bytes until the 40k prefill completes.
function httpChatLong(bodyObj, timeoutMs = 2700000) {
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
        try { resolve(JSON.parse(buf)); } catch (e) { reject(new Error('bad JSON response: ' + buf.slice(0, 200))); }
      });
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error('httpChatLong inactivity timeout')));
    req.on('error', reject);
    req.end(data);
  });
}
const chatSimple = (content, maxTokens) => chat({
  model: 'x', messages: [{ role: 'user', content }], max_tokens: maxTokens, temperature: 0,
  chat_template_kwargs: { enable_thinking: false },
});
async function warnIfBusy() {
  try {
    const s = await jjson(`${API}/slots`, {}, 10000);
    if ((s || []).some((x) => x.is_processing)) log('  WARNING: console busy (user workload?) - results may be contended');
  } catch { /* ignore */ }
}

// ---------------- shallow bench (identical protocol to campaign lanes) ----------------
const PROMPTS = {
  prose: 'Explain in detail how NVMe solid-state drives work: NAND flash cells, pages and blocks, wear leveling, garbage collection, and error correction. Be thorough and technical.',
  code: 'Repeat the following TypeScript code block exactly three times verbatim, then stop:\n\n```typescript\nfunction parseInput(input: string): number {\n  if (input == null) {\n    throw new TypeError("input must not be null");\n  }\n  const trimmed = input.trim();\n  if (trimmed.length === 0) {\n    return 0;\n  }\n  const value = Number(trimmed);\n  if (Number.isNaN(value)) {\n    throw new RangeError("input is not a number: " + trimmed);\n  }\n  if (value < -1000000 || value > 1000000) {\n    throw new RangeError("input out of bounds: " + trimmed);\n  }\n  return value;\n}\n\nfunction stringifyInput(value: number): string {\n  if (!Number.isFinite(value)) {\n    return "null";\n  }\n  return value.toFixed(2);\n}\n```\n',
};
async function decodeBench() {
  const out = {}; const snaps = {};
  snaps.m0 = await metrics(); await sleep(1500);
  for (const name of ['prose', 'code']) {
    await chatSimple(PROMPTS[name], 64);
    await chatSimple(PROMPTS[name], 256);
    const j = await chatSimple(PROMPTS[name], 256);
    out[name] = { tok_s: j.timings ? +j.timings.predicted_per_second.toFixed(1) : null, n: j.timings ? j.timings.predicted_n : null };
    await sleep(2000);
    snaps[name === 'prose' ? 'm1' : 'm2'] = await metrics();
  }
  return { out, snaps };
}
const WORDS = ('ability able about above across act add admit affect afford agree air allow almost alone along already also always among amount animal another answer appear area argue arm around arrive art article ask attention away ball bank base beautiful begin below benefit between billion bit body book born budget build business buy call camera campaign cancer candidate capital car career carry center century certain chair challenge chance change character charge check child choice choose church citizen city claim class clean clear client clock close coach cold collect college color come common community company compare computer concern condition conference confirm consider contain content continue control cool corner cost could count country course cover create credit crime cultural current customer cut damage danger dark data daughter dead deal death decide decision deep defense degree demand democracy describe design desire detail determine develop device die difference difficult dinner direct doctor dog door doubt draw dream drive drop dry during each early earth ease east easy edge education effort egg eight either electric strong street structure student study stuff style subject success sudden suffer summer sun supply support sure surface sweet system table talk tax teacher team technology television tell ten term terrible text than thank theory there thick thin thing think third those though thought thousand threat three through throw thus ticket time tiny tip tired title today together token tomorrow tone tonight too tool top topic total touch tour toward town track trade traditional training travel treat tree trip trouble true trust truth try turn twelve twenty type typical unable under understand union unit university upon use used useful user usual value various very view village visit voice vote wait walk wall want war watch water wave way weak weapon wear weather week weight welcome west western what when whether which while white whole whose wide wife wild will win wind window wine wing winner winter wish within without woman wonder wood word work world worry worth write yard year yellow yes yesterday yet you young your yourself').split(/\s+/);
async function prefillBench() {
  const words = [];
  for (let i = 0; i < 2500; i++) words.push(WORDS[Math.floor(Math.random() * WORDS.length)]);
  const content = words.join(' ') + '\n\nReply with exactly one word: ready.';
  await sleep(1500);
  const j = await chatSimple(content, 8);
  await sleep(1000);
  return { prefill_tok_s: j.timings ? +j.timings.prompt_per_second.toFixed(1) : null, prefill_n: j.timings ? j.timings.prompt_n : null };
}

// ---------------- depth bench (from depth-bench.js) ----------------
function makeFiller(target) {
  const parts = [];
  let approx = 0, sec = 0;
  while (approx < target) {
    sec++;
    const n = 55 + Math.floor(Math.random() * 15);
    const w = [];
    for (let i = 0; i < n; i++) w.push(WORDS[Math.floor(Math.random() * WORDS.length)]);
    const s = `Section ${sec}: ${w.join(' ')}. This section is part of a long context used for measuring decode performance at depth on the PS5 inference server, and it must be processed like any other user content in the conversation history so the key value cache really grows.`;
    parts.push(s);
    approx += s.length / 3.6;
  }
  return parts.join('\n');
}
const DEPTH_QUESTION = '\n\nQuestion: what is 17*23? Answer with only the number.';
async function depthBench(label, targetTokens) {
  await warnIfBusy();
  const filler = makeFiller(targetTokens);
  const content = filler + DEPTH_QUESTION;
  log(`  depth[${label}]: filling ~${targetTokens} tokens (minutes)...`);
  const samples = [];
  const t0 = Date.now();
  // fill request: 40k tokens of prefill at ~67 tok/s ~= 10 min -> needs the no-headers-timeout path
  const r1 = await httpChatLong({
    model: 'x', messages: [{ role: 'user', content }], max_tokens: 64, temperature: 0,
    chat_template_kwargs: { enable_thinking: false },
  });
  if (!r1.timings) throw new Error(`depth fill failed: ${JSON.stringify(r1).slice(0, 200)}`);
  const push = (r, i) => {
    const t = r.timings || {};
    samples.push({
      sample: i, wall_s: +((Date.now() - t0) / 1000).toFixed(1),
      prompt_n: t.prompt_n, prefill_tok_s: t.prompt_per_second ? +t.prompt_per_second.toFixed(1) : null,
      decode_tok_s: t.predicted_per_second ? +t.predicted_per_second.toFixed(1) : null,
      content: r.choices && r.choices[0] ? String(r.choices[0].message.content).slice(0, 20) : null,
    });
    log(`    ${label} sample ${i}: prompt_n=${t.prompt_n} decode=${samples[samples.length - 1].decode_tok_s} tok/s`);
  };
  push(r1, 'fill');
  for (let i = 2; i <= 3; i++) push(await chatSimple(content, 64), 'cached-' + i);
  fs.writeFileSync(`${DIR}/bench/bench-depth-${label}.json`, JSON.stringify(samples, null, 1));
  const depthVals = samples.map((s) => s.decode_tok_s).filter((v) => v != null);
  return { samples, depth_avg: +(depthVals.reduce((a, b) => a + b, 0) / depthVals.length).toFixed(1) };
}

// ---------------- CSV ----------------
const COLS = ['phase', 'label', 'prose_tok_s', 'code_tok_s', 'prefill_tok_s', 'prose_accept_pct', 'code_accept_pct', 'depth_avg', 'regression', 'note'];
const csvRows = [];
function writeCsv() {
  const esc = (x) => { const s = x === undefined || x === null ? '' : String(x); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  fs.writeFileSync(CSV, COLS.map(esc).join(',') + '\n' + csvRows.map((r) => COLS.map((c) => esc(r[c])).join(',')).join('\n') + '\n');
}

// ---------------- main ----------------
async function main() {
  // --- phase 0: sanity ---
  const ngRaw = fs.readFileSync(DIR + '/ng-results.csv', 'utf8').trim();
  const ngLines = ngRaw.split('\n').map((l) => l.split(',').map((c) => c.replace(/^"|"$/g, '')));
  const ngHdr = ngLines[0];
  const ngObjs = ngLines.slice(1).map((r) => Object.fromEntries(ngHdr.map((h, i) => [h, r[i] ?? ''])));
  const reg = ngObjs.find((o) => o.name === 'REGRESSION');
  if (!reg || reg.status !== 'passed') {
    log('FATAL: ng-campaign regression did not pass (status=' + (reg ? reg.status : 'missing') + ') - aborting, touching nothing');
    process.exit(2);
  }
  log(`ng regression passed (391=${reg.note || 'ok'})`);

  const goldenLocal = fs.readFileSync(GOLDEN_LOCAL, 'utf8');
  const cur = await mgrGetText('/data/PS5LM/app-args.txt');
  if (norm(cur.content) !== norm(goldenLocal)) {
    log('FATAL: console args differ from local golden - aborting');
    process.exit(2);
  }
  log(`golden verified on console (sha256 ${sha(norm(goldenLocal)).slice(0, 16)}...)`);

  // base lane from the env campaign for comparison
  const baseRaw = fs.readFileSync(DIR + '/campaign-results.csv', 'utf8').trim();
  const baseLines = baseRaw.split('\n').map((l) => l.split(',').map((c) => c.replace(/^"|"$/g, '')));
  const baseHdr = baseLines[0];
  const base = Object.fromEntries(baseHdr.map((h, i) => [h, baseLines.find((r) => r[0] === 'base')[i] ?? '']));
  const baseProse = parseFloat(base.prose_tok_s), baseCode = parseFloat(base.code_tok_s);
  log(`base reference: prose ${baseProse} code ${baseCode}`);

  // winners: lanes with a clear win (>3 tok/s, outside the noise band) on prose or code
  const winners = ngObjs.filter((o) => o.name !== 'REGRESSION' && o.status === 'benched' &&
    ((parseFloat(o.prose_tok_s) || 0) > baseProse + 3 || (parseFloat(o.code_tok_s) || 0) > baseCode + 3));
  if (!winners.length) { log('no winners found in ng-results.csv - nothing to install'); process.exit(0); }
  const eol = goldenLocal.includes('\r\n') ? '\r\n' : '\n';
  const marker = '--spec-type' + eol + 'ngram-mod' + eol;
  if (!goldenLocal.includes(marker)) { log('FATAL: marker missing'); process.exit(2); }
  let combo = goldenLocal;
  for (const w of winners) {
    const flagMap = { ngmin24: ['--spec-ngram-mod-n-min', '24'], ngmax128: ['--spec-ngram-mod-n-max', '128'], ngmatch16: ['--spec-ngram-mod-n-match', '16'] };
    const f = flagMap[w.name];
    if (f) { combo = combo.replace(marker, marker + f[0] + eol + f[1] + eol); log(`combo includes ${w.name} (${f[0]} ${f[1]}): prose ${w.prose_tok_s} code ${w.code_tok_s}`); }
  }
  fs.writeFileSync(DIR + '/qwen4-app-args.combo.txt', combo);

  // --- phase 1: golden depth ---
  log('=== phase 1: golden depth bench (~40k) ===');
  const gDepth = await depthBench('golden', 40000);
  csvRows.push({ phase: 'depth', label: 'golden', depth_avg: gDepth.depth_avg });
  writeCsv();

  // --- phase 2: combo shallow ---
  log('=== phase 2: combo shallow bench ===');
  await mgrSaveText('/data/PS5LM/app-args.txt', combo, cur.version);
  const back = (await mgrGetText('/data/PS5LM/app-args.txt')).content;
  if (norm(back) !== norm(combo)) throw new Error('combo readback mismatch');
  log('  combo args pushed+verified');
  await mgrCreateQuit();
  let down = false;
  { const end = Date.now() + 240000; while (Date.now() < end) { if (!(await health())) { down = true; break; } await sleep(3000); } }
  if (!down) throw new Error('server did not stop');
  await sleep(3000);
  await mgrLaunch();
  if (!(await waitUp())) throw new Error('combo boot failed');
  await sleep(3000);
  const appLog = (await mgrGetText('/data/PS5LM/app.log')).content;
  if (/GGML_ASSERT|out of memory|ErrorOutOfDeviceMemory|failed to create|bad_alloc|unknown argument|invalid argument/.test(appLog)) {
    log('  FATAL: error patterns in combo boot log - restoring golden');
    await mgrSaveText('/data/PS5LM/app-args.txt', goldenLocal);
    await mgrCreateQuit(); await sleep(20000); await mgrLaunch(); await waitUp();
    process.exit(2);
  }
  log(`  combo booted (version ${(appLog.match(/version ([\d.]+)/) || [])[1]})`);
  await chatSimple('Say ok.', 8);
  const db = await decodeBench();
  const dP = dMetrics(db.snaps.m0, db.snaps.m1), dC = dMetrics(db.snaps.m1, db.snaps.m2);
  const pb = await prefillBench();
  const comboShallow = {
    prose: db.out.prose.tok_s, code: db.out.code.tok_s, prefill: pb.prefill_tok_s,
    accP: pct(dP.spec_decode_num_accepted_tokens_total, dP.spec_decode_num_draft_tokens_total),
    accC: pct(dC.spec_decode_num_accepted_tokens_total, dC.spec_decode_num_draft_tokens_total),
  };
  log(`  combo shallow: prose ${comboShallow.prose} code ${comboShallow.code} prefill ${comboShallow.prefill} | accept P ${comboShallow.accP}% C ${comboShallow.accC}%`);
  csvRows.push({
    phase: 'shallow', label: 'combo',
    prose_tok_s: comboShallow.prose, code_tok_s: comboShallow.code, prefill_tok_s: comboShallow.prefill,
    prose_accept_pct: comboShallow.accP, code_accept_pct: comboShallow.accC,
  });
  writeCsv();

  // --- phase 3: combo depth ---
  log('=== phase 3: combo depth bench (~40k) ===');
  const cDepth = await depthBench('combo', 40000);
  csvRows.push({ phase: 'depth', label: 'combo', depth_avg: cDepth.depth_avg });
  writeCsv();

  // --- phase 4: combo regression ---
  log('=== phase 4: combo regression ===');
  const regOut = {};
  try {
    const r391 = await chat(JSON.parse(fs.readFileSync(DIR + '/test-391.json', 'utf8')), 300000);
    regOut.c391 = r391.choices && r391.choices[0] ? String(r391.choices[0].message.content).trim().slice(0, 10) : null;
    const rt = await chat(JSON.parse(fs.readFileSync(DIR + '/test-toolcall.json', 'utf8')), 300000);
    regOut.tools = rt.choices && rt.choices[0] && rt.choices[0].message.tool_calls ? rt.choices[0].message.tool_calls[0].function.name : 'NONE';
    const rv = await chat(JSON.parse(fs.readFileSync(DIR + '/test-vision-request.json', 'utf8')), 300000);
    regOut.vision = rv.choices && rv.choices[0] ? String(rv.choices[0].message.content).trim().slice(0, 30) : null;
    regOut.pass = regOut.c391 === '391' && regOut.tools === 'get_weather' && /red/i.test(String(regOut.vision));
    log(`  regression: 391=${regOut.c391} tools=${regOut.tools} vision="${regOut.vision}" -> ${regOut.pass ? 'PASS' : 'CHECK'}`);
  } catch (e) { regOut.pass = false; log('  regression failed:', e.message.slice(0, 150)); }

  // --- phase 5: verdict ---
  const WIN_PROSE = baseProse + 4, WIN_CODE = baseCode + 8;
  const ok = regOut.pass && comboShallow.prose >= WIN_PROSE && comboShallow.code >= WIN_CODE &&
    cDepth.depth_avg >= gDepth.depth_avg - 1.0;
  log(`verdict: shallow prose ${comboShallow.prose} >= ${WIN_PROSE}? code ${comboShallow.code} >= ${WIN_CODE}? depth ${cDepth.depth_avg} vs golden ${gDepth.depth_avg}? regression ${regOut.pass} => ${ok ? 'INSTALL COMBO' : 'RESTORE GOLDEN'}`);
  csvRows.push({ phase: 'verdict', label: ok ? 'install-combo' : 'restore-golden', regression: regOut.pass ? 'passed' : 'failed', note: `prose>=${WIN_PROSE} code>=${WIN_CODE} depth golden=${gDepth.depth_avg} combo=${cDepth.depth_avg}` });
  writeCsv();

  if (ok) {
    // rollback copy on console + keep local golden untouched
    await mgrSaveText('/data/PS5LM/app-args.golden-rollback.txt', goldenLocal);
    const rb = (await mgrGetText('/data/PS5LM/app-args.golden-rollback.txt')).content;
    if (norm(rb) !== norm(goldenLocal)) throw new Error('rollback copy readback mismatch');
    log('INSTALLED combo as production. Rollback: /data/PS5LM/app-args.golden-rollback.txt (local golden: qwen4-app-args.txt)');
    log(`combo sha256: ${sha(norm(combo))}`);
    log(`golden sha256: ${sha(norm(goldenLocal))} (unchanged, kept at ${GOLDEN_LOCAL})`);
  } else {
    await mgrSaveText('/data/PS5LM/app-args.txt', goldenLocal);
    const rb = (await mgrGetText('/data/PS5LM/app-args.txt')).content;
    if (norm(rb) !== norm(goldenLocal)) throw new Error('golden restore readback mismatch');
    await mgrCreateQuit();
    let down2 = false;
    const end = Date.now() + 240000; while (Date.now() < end) { if (!(await health())) { down2 = true; break; } await sleep(3000); }
    if (!down2) log('  WARNING: server did not stop for golden restore restart');
    await sleep(3000);
    await mgrLaunch();
    if (!(await waitUp())) { log('FATAL: golden restore boot failed - manual launch may be needed'); process.exit(2); }
    log('RESTORED golden production args; server running on golden');
  }
  log('FINALE COMPLETE ->', CSV);
}
main().catch((e) => { console.error('FINALE ERROR:', e); process.exit(1); });
