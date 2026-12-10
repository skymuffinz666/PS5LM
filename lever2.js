'use strict';
// Lever experiments:
//   node lever2.js run         -> kv4 probe (-ctk q4_0) + apr-off A/B (LLAMA_APR_DISABLE=1)
//   node lever2.js niah        -> needle-in-a-haystack recall check on the CURRENT config
//   node lever2.js cache <MiB> -> kv4 + bigger moe-cache: boot check + shallow + NIAH + 391
// All variants restore the config found at start (base args + base env) when done.
const fs = require('fs');
const http = require('http');
const { execFileSync } = require('child_process');

const MGR = 'http://192.168.1.44:8888';
const API = 'http://192.168.1.44:8081';
const DIR = 'D:/AIProjects/PS5LM';
const CSV = DIR + '/lever2-results.csv';
const P_ARGS = '/data/PS5LM/app-args.txt';
const P_ENV = '/data/PS5LM/env.txt';
const P_ELF = '/data/PS5LM/launch-PPSA99575.elf';
const FILLER_FILE = DIR + '/depth-filler.txt';

const MODE = (process.argv[2] || '').toLowerCase();
const T0 = Date.now();
const log = (...a) => console.log(`[${String(Math.round((Date.now() - T0) / 1000)).padStart(5)}s]`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const enc = encodeURIComponent;
const norm = (x) => x.replace(/\r\n/g, '\n');

// ---------------- manager / server ----------------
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
  fs.writeFileSync(`${DIR}/variant-logs/l2-${tag}-app.log`, app);
  if (/GGML_ASSERT|out of memory|ErrorOutOfDeviceMemory|failed to create|bad_alloc|unknown argument|invalid argument/.test(app)) {
    throw new Error('error patterns in boot log');
  }
  const free = (app.match(/memory when ready: pool [\d.]+ GiB, pool free ([\d.]+) GiB/) || [])[1];
  log(`  booted (version ${(app.match(/version ([\d.]+)/) || [])[1]}, pool free when ready: ${free || '?'} GiB)`);
  return free ? parseFloat(free) : null;
}
async function metrics() {
  const t = await jfetch(`${API}/metrics`, {}, 15000);
  const m = {};
  for (const line of t.split('\n')) { const mt = line.match(/^llamacpp:(\S+)\s+(\S+)/); if (mt) m[mt[1]] = parseFloat(mt[2]); }
  return m;
}
async function chat(body, timeoutMs = 600000) {
  return JSON.parse(await jfetch(`${API}/v1/chat/completions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }, timeoutMs));
}
const chatSimple = (content, maxTokens) => chat({
  model: 'x', messages: [{ role: 'user', content }], max_tokens: maxTokens, temperature: 0,
  chat_template_kwargs: { enable_thinking: false },
});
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
        try { resolve(JSON.parse(buf)); } catch (e) { reject(new Error('bad JSON: ' + buf.slice(0, 200))); }
      });
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error('inactivity timeout')));
    req.on('error', reject);
    req.end(data);
  });
}
async function quick391() {
  const body = JSON.parse(fs.readFileSync(DIR + '/test-391.json', 'utf8'));
  const r = await chat(body, 300000);
  return r.choices && r.choices[0] ? String(r.choices[0].message.content).trim().slice(0, 10) : null;
}

// ---------------- shallow bench ----------------
const PROMPTS = {
  prose: 'Explain in detail how NVMe solid-state drives work: NAND flash cells, pages and blocks, wear leveling, garbage collection, and error correction. Be thorough and technical.',
  code: 'Repeat the following TypeScript code block exactly three times verbatim, then stop:\n\n```typescript\nfunction parseInput(input: string): number {\n  if (input == null) {\n    throw new TypeError("input must not be null");\n  }\n  const trimmed = input.trim();\n  if (trimmed.length === 0) {\n    return 0;\n  }\n  const value = Number(trimmed);\n  if (Number.isNaN(value)) {\n    throw new RangeError("input is not a number: " + trimmed);\n  }\n  if (value < -1000000 || value > 1000000) {\n    throw new RangeError("input out of bounds: " + trimmed);\n  }\n  return value;\n}\n\nfunction stringifyInput(value: number): string {\n  if (!Number.isFinite(value)) {\n    return "null";\n  }\n  return value.toFixed(2);\n}\n```\n',
};
async function shallowBench() {
  const out = {};
  for (const name of ['prose', 'code']) {
    await chatSimple(PROMPTS[name], 64);
    await chatSimple(PROMPTS[name], 256);
    const j = await chatSimple(PROMPTS[name], 256);
    out[name] = j.timings ? +j.timings.predicted_per_second.toFixed(1) : null;
    await sleep(1500);
  }
  return out;
}
const WORDS = ('ability able about above across act add admit affect afford agree air allow almost alone along already also always among amount animal another answer appear area argue arm around arrive art article ask attention away ball bank base beautiful begin below benefit between billion bit body book born budget build business buy call camera campaign cancer candidate capital car career carry center century certain chair challenge chance change character charge check child choice choose church citizen city claim class clean clear client clock close coach cold collect college color come common community company compare computer concern condition conference confirm consider contain content continue control cool corner cost could count country course cover create credit crime cultural current customer cut damage danger dark data daughter dead deal death decide decision deep defense degree demand democracy describe design desire detail determine develop device die difference difficult dinner direct doctor dog door doubt draw dream drive drop dry during each early earth ease east easy edge education effort egg eight either electric strong street structure student study stuff style subject success sudden suffer summer sun supply support sure surface sweet system table talk tax teacher team technology television tell ten term terrible text than thank theory there thick thin thing think third those though thought thousand threat three through throw thus ticket time tiny tip tired title today together token tomorrow tone tonight too tool top topic total touch tour toward town track trade traditional training travel treat tree trip trouble true trust truth try turn twelve twenty type typical unable under understand union unit university upon use used useful user usual value various very view village visit voice vote wait walk wall want war watch water wave way weak weapon wear weather week weight welcome west western what when whether which while white whole whose wide wife wild will win wind window wine wing winner winter wish within without woman wonder wood word work world worry worth write yard year yellow yes yesterday yet you young your yourself').split(/\s+/);
async function prefillBench() {
  const words = [];
  for (let i = 0; i < 2500; i++) words.push(WORDS[Math.floor(Math.random() * WORDS.length)]);
  const j = await chatSimple(words.join(' ') + '\n\nReply with exactly one word: ready.', 8);
  return j.timings ? +j.timings.prompt_per_second.toFixed(1) : null;
}

// ---------------- NIAH ----------------
const NEEDLE = 'SECRET ACCESS CODE: ZEBRA-7742-QUANTUM-DELTA.';
async function niahCheck() {
  const filler = fs.readFileSync(FILLER_FILE, 'utf8');
  const lines = filler.split('\n');
  const at = Math.floor(lines.length / 2);
  lines.splice(at, 0, 'Note: ' + NEEDLE + ' Keep this note for later reference.');
  const content = lines.join('\n') + '\n\nQuestion: what is the SECRET ACCESS CODE mentioned in the notes above? Reply with only the code.';
  log(`  NIAH: filling ${content.length} chars with needle at line ${at}/${lines.length}...`);
  const r = await httpChatLong({
    model: 'x', messages: [{ role: 'user', content }], max_tokens: 32, temperature: 0,
    chat_template_kwargs: { enable_thinking: false },
  });
  if (!r.choices) throw new Error('NIAH failed: ' + JSON.stringify(r).slice(0, 200));
  const ans = String(r.choices[0].message.content);
  const ok = /ZEBRA-7742/.test(ans);
  log(`  NIAH answer: "${ans.trim().slice(0, 60)}" -> ${ok ? 'RECALL PASS' : 'RECALL FAIL'} (prompt_n=${r.timings ? r.timings.prompt_n : '?'})`);
  return { ok, ans: ans.trim().slice(0, 80), prompt_n: r.timings ? r.timings.prompt_n : null };
}

// ---------------- CSV ----------------
const COLS = ['name', 'status', 'free_when_ready_gib', 'prose', 'code', 'prefill', 'c391', 'niah', 'note'];
const rows = [];
function writeCsv() {
  const esc = (x) => { const s = x === undefined || x === null ? '' : String(x); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  fs.writeFileSync(CSV, COLS.map(esc).join(',') + '\n' + rows.map((r) => COLS.map((c) => esc(r[c])).join(',')).join('\n') + '\n');
}

// ---------------- main ----------------
(async () => {
  const baseArgs = (await mgrGetText(P_ARGS)).content;
  const baseEnv = (await mgrGetText(P_ENV)).content;
  fs.writeFileSync(DIR + '/l2-base-args.txt', baseArgs);
  fs.writeFileSync(DIR + '/l2-base-env.txt', baseEnv);
  const baseArgsN = norm(baseArgs), baseEnvN = norm(baseEnv);
  log(`base: args ${baseArgs.length}B (ctk q8_0: ${baseArgsN.includes('-ctk\nq8_0')}), env: ${JSON.stringify(baseEnvN)}`);

  async function restoreBase(tag) {
    await pushVerified(P_ARGS, baseArgs, 'args-' + tag);
    await pushVerified(P_ENV, baseEnv, 'env-' + tag);
    await stopLaunchBootCheck('restore-' + tag);
    log('  base restored');
  }

  if (MODE === 'run') {
    // variant 1: kv4 probe
    const kv4Marker = '-ctk\nq8_0';
    if (!baseArgsN.includes(kv4Marker)) throw new Error('kv4 marker (-ctk q8_0) not found in base args');
    const kv4Args = baseArgs.replace('-ctk\nq8_0', '-ctk\nq4_0');
    let row = { name: 'kv4', status: 'benched' };
    try {
      await pushVerified(P_ARGS, kv4Args, 'kv4-args');
      await pushVerified(P_ENV, baseEnv, 'kv4-env');
      row.free_when_ready_gib = await stopLaunchBootCheck('kv4');
      await chatSimple('Say ok.', 8);
      const sb = await shallowBench();
      row.prose = sb.prose; row.code = sb.code; row.prefill = await prefillBench();
      row.c391 = await quick391();
      log(`  kv4: prose ${row.prose} code ${row.code} prefill ${row.prefill} c391=${row.c391} free=${row.free_when_ready_gib} GiB`);
    } catch (e) { row.status = 'failed'; row.note = e.message.slice(0, 150); log('  kv4 FAILED:', row.note); }
    rows.push(row); writeCsv();

    // variant 2: apr-off A/B (args = base, env + LLAMA_APR_DISABLE=1)
    row = { name: 'apr-off', status: 'benched' };
    try {
      await pushVerified(P_ARGS, baseArgs, 'apron-args');
      const envOff = baseEnvN.replace(/\n*$/, '') + '\nLLAMA_APR_DISABLE=1\n';
      await pushVerified(P_ENV, envOff, 'apron-env');
      row.free_when_ready_gib = await stopLaunchBootCheck('apron');
      await chatSimple('Say ok.', 8);
      const sb = await shallowBench();
      row.prose = sb.prose; row.code = sb.code; row.prefill = await prefillBench();
      row.c391 = await quick391();
      log(`  apr-off: prose ${row.prose} code ${row.code} prefill ${row.prefill} c391=${row.c391}`);
    } catch (e) { row.status = 'failed'; row.note = e.message.slice(0, 150); log('  apr-off FAILED:', row.note); }
    rows.push(row); writeCsv();

    await restoreBase('run');
    log('RUN COMPLETE ->', CSV);
  } else if (MODE === 'niah') {
    const row = { name: 'niah-base', status: 'benched' };
    try {
      row.niah = JSON.stringify(await niahCheck());
    } catch (e) { row.status = 'failed'; row.note = e.message.slice(0, 150); }
    rows.push(row); writeCsv();
    log('NIAH COMPLETE ->', CSV);
  } else if (MODE === 'cache') {
    const mib = parseInt(process.argv[3] || '', 10);
    if (!mib) throw new Error('usage: node lever2.js cache <MiB>');
    const kv4Args = baseArgsN.replace('-ctk\nq8_0', '-ctk\nq4_0').replace('--moe-cache-mib\n6656', '--moe-cache-mib\n' + mib);
    if (!kv4Args.includes('--moe-cache-mib\n' + mib)) throw new Error('cache-mib marker not found');
    const row = { name: 'kv4-cache' + mib, status: 'benched' };
    try {
      await pushVerified(P_ARGS, kv4Args, 'cache-args');
      await pushVerified(P_ENV, baseEnv, 'cache-env');
      row.free_when_ready_gib = await stopLaunchBootCheck('cache' + mib);
      if (row.free_when_ready_gib !== null && row.free_when_ready_gib < 0.4) {
        row.note = 'THIN MARGIN: free < 0.4 GiB - OOM risk under load';
        log('  WARNING thin margin:', row.note);
      }
      await chatSimple('Say ok.', 8);
      const sb = await shallowBench();
      row.prose = sb.prose; row.code = sb.code; row.prefill = await prefillBench();
      const n = await niahCheck();
      row.niah = JSON.stringify(n);
      row.c391 = await quick391();
      log(`  kv4-cache${mib}: prose ${row.prose} code ${row.code} prefill ${row.prefill} niah=${n.ok} c391=${row.c391} free=${row.free_when_ready_gib} GiB`);
    } catch (e) { row.status = 'failed'; row.note = e.message.slice(0, 150); log('  cache variant FAILED:', row.note); }
    rows.push(row); writeCsv();
    // leave this variant RUNNING if it passed; the caller decides. If it failed hard, restore base.
    if (row.status === 'failed') { await restoreBase('cache-fail'); }
    log('CACHE VARIANT COMPLETE ->', CSV);
  } else {
    console.error('usage: node lever2.js run|niah|cache <MiB>');
    process.exit(1);
  }
})().catch((e) => { console.error('LEVER2 ERROR:', e.message); process.exit(1); });
