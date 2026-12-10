'use strict';
// PS5LM tuning campaign — sweeps MoE-cache / APR-prefetch knobs on the PS5.
// Per variant: push env.txt -> graceful quit (previous session ends) -> fetch logs
//   (attribute telemetry to previous variant) -> launch -> warmup -> decode bench
//   -> prefill bench (fresh random prompt, cache-busted) -> metrics deltas -> CSV.
// Usage: node campaign.js plan|smoke|run
const fs = require('fs');

const MGR = 'http://192.168.1.44:8888';
const API = 'http://192.168.1.44:8081';
const DIR = 'D:/AIProjects/PS5LM';
const LOGDIR = DIR + '/variant-logs';
const CSV = DIR + '/campaign-results.csv';
fs.mkdirSync(LOGDIR, { recursive: true });

const MODE = (process.argv[2] || 'plan').toLowerCase();
const T0 = Date.now();
const log = (...a) => console.log(`[${String(Math.round((Date.now() - T0) / 1000)).padStart(5)}s]`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const enc = encodeURIComponent;

const P_ENV = '/data/PS5LM/env.txt';
const P_ELF = '/data/PS5LM/launch-PPSA99575.elf';
const P_APPLOG = '/data/PS5LM/app.log';
const P_LLOG = '/data/PS5LM/llama.log';

// ---------------- HTTP ----------------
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
  catch (e) { log('  quit create (may already exist):', e.message.slice(0, 100)); }
  const list = await jjson(`${MGR}/api/list?path=${enc('/data/PS5LM')}`);
  if (!(list.entries || []).some((e) => e.name === 'quit')) throw new Error('quit file not present after create');
}
async function mgrLaunch() {
  const t = await jfetch(`${MGR}/api/launch-elf`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `path=${enc(P_ELF)}`,
  });
  log('  launch-elf:', t.slice(0, 80));
}

// ---------------- server ----------------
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
async function metrics() {
  const t = await jfetch(`${API}/metrics`, {}, 15000);
  const m = {};
  for (const line of t.split('\n')) {
    const mt = line.match(/^llamacpp:(\S+)\s+(\S+)/);
    if (mt) m[mt[1]] = parseFloat(mt[2]);
  }
  return m;
}
const SPEC_KEYS = ['spec_decode_num_draft_tokens_total', 'spec_decode_num_accepted_tokens_total',
  'spec_decode_num_drafts_total', 'prompt_tokens_total', 'prompt_tokens_cached_total',
  'tokens_predicted_total', 'prompt_seconds_total', 'tokens_predicted_seconds_total'];
function dMetrics(a, b) { const o = {}; for (const k of SPEC_KEYS) o[k] = (b[k] || 0) - (a[k] || 0); return o; }
const pct = (acc, dr) => (dr ? +(100 * acc / dr).toFixed(1) : null);

async function chat(body, timeoutMs = 600000) {
  return jjson(`${API}/v1/chat/completions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }, timeoutMs);
}
const chatSimple = (content, maxTokens) => chat({
  model: 'x', messages: [{ role: 'user', content }], max_tokens: maxTokens, temperature: 0,
  chat_template_kwargs: { enable_thinking: false },
});
async function waitIdle(maxMs = 90000) {
  const end = Date.now() + maxMs;
  while (Date.now() < end) {
    try {
      const s = await jjson(`${API}/slots`, {}, 10000);
      if (!(s || []).some((x) => x.is_processing)) return false;
    } catch { return false; }
    await sleep(5000);
  }
  return true;
}

// ---------------- benches ----------------
const PROMPTS = {
  prose: 'Explain in detail how NVMe solid-state drives work: NAND flash cells, pages and blocks, wear leveling, garbage collection, and error correction. Be thorough and technical.',
  code: 'Repeat the following TypeScript code block exactly three times verbatim, then stop:\n\n```typescript\nfunction parseInput(input: string): number {\n  if (input == null) {\n    throw new TypeError("input must not be null");\n  }\n  const trimmed = input.trim();\n  if (trimmed.length === 0) {\n    return 0;\n  }\n  const value = Number(trimmed);\n  if (Number.isNaN(value)) {\n    throw new RangeError("input is not a number: " + trimmed);\n  }\n  if (value < -1000000 || value > 1000000) {\n    throw new RangeError("input out of bounds: " + trimmed);\n  }\n  return value;\n}\n\nfunction stringifyInput(value: number): string {\n  if (!Number.isFinite(value)) {\n    return "null";\n  }\n  return value.toFixed(2);\n}\n```\n',
};
async function decodeBench() {
  const out = {}; const snaps = {};
  snaps.m0 = await metrics(); await sleep(1500);
  for (const name of ['prose', 'code']) {
    await chatSimple(PROMPTS[name], 64);   // warmup
    await chatSimple(PROMPTS[name], 256);  // measured A (discarded)
    const j = await chatSimple(PROMPTS[name], 256); // measured B (reported)
    out[name] = {
      tok_s: j.timings ? +j.timings.predicted_per_second.toFixed(1) : null,
      n: j.timings ? j.timings.predicted_n : null,
      finish: j.choices && j.choices[0] ? j.choices[0].finish_reason : null,
    };
    await sleep(2000);
    snaps[name === 'prose' ? 'm1' : 'm2'] = await metrics();
  }
  return { out, snaps };
}
const WORDS = ('ability able about above across act add admit affect afford agree air allow almost alone along already also always among amount animal another answer appear area argue arm around arrive art article ask attention away ball bank base beautiful begin below benefit between billion bit body book born budget build business buy call camera campaign cancer candidate capital car career carry center century certain chair challenge chance change character charge check child choice choose church citizen city claim class clean clear client clock close coach cold collect college color come common community company compare computer concern condition conference confirm consider contain content continue control cool corner cost could count country course cover create credit crime cultural current customer cut damage danger dark data daughter dead deal death decide decision deep defense degree demand democracy describe design desire detail determine develop device die difference difficult dinner direct doctor dog door doubt draw dream drive drop dry during each early earth ease east easy edge education effort egg eight either electric strong street structure student study stuff style subject success sudden suffer summer sun supply support sure surface sweet system table talk tax teacher team technology television tell ten term terrible text than thank theory there thick thin thing think third those though thought thousand threat three through throw thus ticket time tiny tip tired title today together token tomorrow tone tonight too tool top topic total touch tour toward town track trade traditional training travel treat tree trip trouble true trust truth try turn twelve twenty type typical unable under understand union unit university upon use used useful user usual value various very view village visit voice vote wait walk wall want war watch water wave way we weak weapon wear weather week weight welcome west western what when whether which while white whole whose wide wife wild will win wind window wine wing winner winter wish within without woman wonder wood word work world worry worth write yard yeah year yellow yes yesterday yet you young your yourself').split(/\s+/);
async function prefillBench() {
  const words = [];
  for (let i = 0; i < 2500; i++) words.push(WORDS[Math.floor(Math.random() * WORDS.length)]);
  const content = words.join(' ') + '\n\nReply with exactly one word: ready.';
  await sleep(1500);
  const m0 = await metrics();
  const j = await chatSimple(content, 8);
  await sleep(2000);
  const m1 = await metrics();
  return {
    prefill_tok_s: j.timings ? +j.timings.prompt_per_second.toFixed(1) : null,
    prefill_n: j.timings ? j.timings.prompt_n : null,
    small_decode_tok_s: j.timings && j.timings.predicted_per_second ? +j.timings.predicted_per_second.toFixed(1) : null,
    d: dMetrics(m0, m1),
  };
}

// ---------------- log fetching + parsing ----------------
async function stopAndFetch(tag) {
  await mgrCreateQuit();
  const down = await waitDown();
  if (!down) throw new Error('server did not end within 4 min after quit');
  log('  server down; fetching logs');
  await sleep(3000);
  let app = '', llama = '';
  try { app = (await mgrGetText(P_APPLOG)).content; } catch (e) { log('  app.log fetch failed:', e.message.slice(0, 80)); }
  try { llama = (await mgrGetText(P_LLOG)).content; } catch (e) { log('  llama.log fetch failed:', e.message.slice(0, 80)); }
  fs.writeFileSync(`${LOGDIR}/${tag}-app.log`, app);
  fs.writeFileSync(`${LOGDIR}/${tag}-llama.log`, llama);
  return parseStats(app, llama);
}
function lastOf(re, txt) { const m = [...txt.matchAll(re)]; return m.length ? m[m.length - 1] : null; }
function parseStats(appTxt, llamaTxt) {
  const txt = appTxt + '\n' + llamaTxt;
  const s = {};
  const hits = [...txt.matchAll(/ubatch\s*(?:<=|>)\s*8:\s*hits = (\d+), misses = (\d+) \((\d+) on the CPU\), hit rate = ([\d.]+)%, uploaded = ([\d.]+) MiB/g)];
  if (hits.length >= 1) {
    s.hit_small_pct = parseFloat(hits[0][4]); s.miss_small = +hits[0][2]; s.hits_small = +hits[0][1]; s.up_small_mib = parseFloat(hits[0][5]);
  }
  if (hits.length >= 2) {
    s.hit_large_pct = parseFloat(hits[1][4]); s.miss_large = +hits[1][2]; s.hits_large = +hits[1][1]; s.up_large_mib = parseFloat(hits[1][5]);
  }
  const g1 = lastOf(/shadow-live \((\d+) layers, (\d+) miss_layers\): miss recall @K\((\d+)\)=([\d.]+)% @4=([\d.]+)% @8=([\d.]+)% @24=([\d.]+)%, full_cover=([\d.]+)%, raw_top10=([\d.]+)%/g, txt);
  if (g1) { s.live_shadow_k = +g1[3]; s.live_recall = parseFloat(g1[4]); s.live_r4 = parseFloat(g1[5]); s.live_r8 = parseFloat(g1[6]); s.live_full_cover = parseFloat(g1[8]); }
  const g2 = lastOf(/shadow2-live \((\d+) layers, (\d+) miss_layers\): il\+2 miss recall @K2\((\d+)\)=([\d.]+)% @4=([\d.]+)% @8=([\d.]+)%, raw_top10=([\d.]+)%/g, txt);
  if (g2) { s.live_shadow2_k = +g2[3]; s.live_shadow2_recall = parseFloat(g2[4]); }
  const g3 = lastOf(/shadow router \(K=(\d+)\): eval_layers=(\d+), miss_layers=(\d+), full_cover=(\d+) \(([\d.]+)%\), miss_recall@K=\d+\/\d+ \(([\d.]+)%\)/g, txt);
  if (g3) { s.sum_shadow_k = +g3[1]; s.sum_full_cover_pct = parseFloat(g3[5]); s.sum_recall_pct = parseFloat(g3[6]); }
  const g4 = txt.match(/read from file: (\d+) calls, (\d+) ranges, ([\d.]+) MiB in ([\d.]+) ms \(([\d.]+) MiB\/s\)/);
  if (g4) { s.nvme_mib = parseFloat(g4[3]); s.nvme_ms = parseFloat(g4[4]); s.nvme_mib_s = parseFloat(g4[5]); }
  const g5 = txt.match(/PS5 APR: prefetch hits = (\d+)\/(\d+) ranges \(([\d.]+)%, ([\d.]+)\/([\d.]+) MiB\), pf_wait = ([\d.]+) ms, sync_apr = ([\d.]+) ms \(([\d.]+) MiB\/s\)/);
  if (g5) { s.apr_pf_hit_pct = parseFloat(g5[3]); s.apr_hit_mib = parseFloat(g5[4]); s.apr_total_mib = parseFloat(g5[5]); s.apr_pf_wait_ms = parseFloat(g5[7]); s.apr_sync_mib_s = parseFloat(g5[9]); }
  const g6 = lastOf(/profile: (\d+) copies: in copy ([\d.]+) ms each \(of it waiting for the ids ([\d.]+) ms\), between copies ([\d.]+) ms; scan [\d.]+, plan [\d.]+, read ([\d.]+), uploads [\d.]+, slot map [\d.]+ ms; ([\d.]+) fills a copy/g, txt);
  if (g6) { s.copy_ms = parseFloat(g6[2]); s.wait_ids_ms = parseFloat(g6[3]); s.read_ms = parseFloat(g6[5]); s.fills_per_copy = parseFloat(g6[6]); }
  const g7 = txt.match(/shadow-router speculative prefetch configured: K1=(\d+) top_m1=(\d+) K2=(\d+) top_m2=(\d+)/);
  if (g7) { s.conf_k1 = +g7[1]; s.conf_k2 = +g7[3]; }
  const g8 = txt.match(/APR speculative prefetch enabled: K=(\d+), prefill_K=(\d+), thresh=([\d.]+), mode=(\d+), min_visits=(\d+)/);
  if (g8) { s.conf_pf_k = +g8[1]; s.conf_prefill_k = +g8[2]; s.conf_pf_mode = +g8[4]; }
  s.err_count = (txt.match(/GGML_ASSERT|out of memory|ErrorOutOfDeviceMemory|failed to create|bad_alloc/gi) || []).length;
  return s;
}
function confirmVariant(name, s) {
  switch (name) {
    case 'sk4': return (s.live_shadow_k === 4 || s.conf_k1 === 4) ? 'yes' : (s.live_shadow_k ? 'NO(live K=' + s.live_shadow_k + ')' : 'unverified');
    case 'sk8': return (s.live_shadow_k === 8 || s.conf_k1 === 8) ? 'yes' : (s.live_shadow_k ? 'NO(live K=' + s.live_shadow_k + ')' : 'unverified');
    case 'sk2k2': return (s.live_shadow2_k === 2 || s.conf_k2 === 2) ? 'yes' : (s.live_shadow2_k ? 'NO(K2=' + s.live_shadow2_k + ')' : 'unverified');
    case 'pfk2': return s.conf_pf_k === 2 ? 'yes' : 'unverified(INFO-gated)';
    case 'pfpk24': return s.conf_prefill_k === 24 ? 'yes' : 'unverified(INFO-gated)';
    case 'pfpk32': return s.conf_prefill_k === 32 ? 'yes' : 'unverified(INFO-gated)';
    default: return 'n/a';
  }
}

// ---------------- env push ----------------
async function pushEnv(content, tag) {
  const norm = (x) => x.replace(/\r\n/g, '\n');
  const local = `${DIR}/env-${tag}.txt`;
  fs.writeFileSync(local, content, 'ascii');
  const { version } = await mgrGetText(P_ENV);
  await mgrSaveText(P_ENV, content, version);
  const back = (await mgrGetText(P_ENV)).content;
  if (norm(back) !== norm(content)) throw new Error(`env readback mismatch for ${tag}`);
  log(`  env[${tag}]: ${content.replace(/\n/g, ' | ').trim()}`);
}

// ---------------- CSV ----------------
const COLS = ['name', 'status', 'confirmed', 'contended', 'prose_tok_s', 'code_tok_s', 'prefill_tok_s',
  'prefill_n', 'prefill_cached', 'small_decode_tok_s', 'prose_accept_pct', 'code_accept_pct',
  'code_drafts', 'code_accepted', 'hit_small_pct', 'hit_large_pct', 'miss_small', 'miss_large',
  'live_shadow_k', 'live_recall', 'live_r4', 'live_r8', 'live_full_cover', 'live_shadow2_k',
  'live_shadow2_recall', 'sum_shadow_k', 'sum_recall_pct', 'sum_full_cover_pct', 'nvme_mib',
  'nvme_mib_s', 'apr_pf_hit_pct', 'apr_sync_mib_s', 'copy_ms', 'wait_ids_ms', 'read_ms',
  'fills_per_copy', 'err_count', 'note'];
function writeCsv(rows) {
  const esc = (x) => { const s = x === undefined || x === null ? '' : String(x); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  fs.writeFileSync(CSV, COLS.map(esc).join(',') + '\n' + rows.map((r) => COLS.map((c) => esc(r[c])).join(',')).join('\n') + '\n');
}

// ---------------- variants ----------------
function buildVariants(baseEnv) {
  const add = (name, extra) => ({ name, env: baseEnv.replace(/\n*$/, '') + '\n' + extra + '\n' });
  return [
    { name: 'base', env: baseEnv },
    add('pfk2', 'LLAMA_APR_PREFETCH_K=2'),
    add('sk2k2', 'LLAMA_APR_SHADOW_K2=2'),
    add('pfpk24', 'LLAMA_APR_PF_PREFILL_K=24'),
    add('pfpk32', 'LLAMA_APR_PF_PREFILL_K=32'),
    add('crf256', 'LLAMA_MOE_CRF_HALF_LIFE=256'),
    add('crf2048', 'LLAMA_MOE_CRF_HALF_LIFE=2048'),
    add('sk4', 'LLAMA_APR_SHADOW_K=4'),
    add('sk8', 'LLAMA_APR_SHADOW_K=8'),
    add('staging64', 'LLAMA_MOE_STREAM_STAGING_KIB=65536'),
  ];
}

// ---------------- main ----------------
async function main() {
  const baseEnv = (await mgrGetText(P_ENV)).content.replace(/\r\n/g, '\n');
  fs.writeFileSync(`${DIR}/env-base.txt`, baseEnv, 'ascii');
  log('base env from console:', JSON.stringify(baseEnv));
  let V = buildVariants(baseEnv);
  if (MODE === 'plan') {
    console.log('\nVariant sweep plan (~7 min each):');
    for (const v of V) console.log(' -', v.name.padEnd(10), v.env.replace(/\n/g, ' | ').trim());
    console.log('\nPer variant: push env -> quit(prev stats) -> launch -> warmup -> decode bench -> prefill bench -> CSV row');
    return;
  }
  if (MODE === 'smoke') V = V.filter((v) => v.name === 'sk4');
  if (MODE !== 'run' && MODE !== 'smoke') { console.error('unknown mode:', MODE); process.exit(1); }

  const rows = [];
  let pending = { name: 'prev-session', status: 'awaiting-stats', note: 'session running before this step' };
  rows.push(pending);
  writeCsv(rows);

  for (let i = 0; i < V.length; i++) {
    const v = V[i];
    log(`=== variant ${v.name} (${i + 1}/${V.length}) ===`);
    try { await pushEnv(v.env, v.name); } catch (e) { log('ENV PUSH FAILED:', e.message); }

    // stop the previous session and harvest its stats for the pending row
    let stats = null;
    try { stats = await stopAndFetch(pending.name); } catch (e) { pending.fetch_error = e.message; pending.status = 'stop-failed'; log('  stop/fetch error:', e.message); }
    if (stats) {
      Object.assign(pending, stats);
      if (i > 0) pending.confirmed = confirmVariant(V[i - 1].name, stats);
      if (pending.status === 'awaiting-stats') pending.status = 'done';
    }
    writeCsv(rows);

    // launch this variant
    let boot = null;
    try {
      await mgrLaunch();
      if (!(await waitUp())) throw new Error('server did not come up within 10 min');
      await sleep(3000);
      const app = (await mgrGetText(P_APPLOG)).content;
      fs.writeFileSync(`${LOGDIR}/${v.name}-boot.log`, app);
      const bad = /GGML_ASSERT|out of memory|ErrorOutOfDeviceMemory|failed to create|bad_alloc/.test(app);
      const ver = (app.match(/version ([\d.]+)/) || [])[1];
      if (bad) throw new Error('error patterns in boot log');
      log(`  booted: version ${ver}`);
    } catch (e) {
      log(`  BOOT FAILED for ${v.name}: ${e.message}`);
      const row = { name: v.name, status: 'boot-failed', note: e.message, env: v.env.replace(/\n/g, ';') };
      rows.push(row); pending = row; writeCsv(rows);
      // recovery: base env + relaunch
      log('  recovery: pushing base env and relaunching');
      try {
        await pushEnv(baseEnv, 'recover');
        await mgrLaunch();
        if (!(await waitUp())) throw new Error('recovery boot failed');
        log('  recovery boot OK; continuing');
      } catch (e2) {
        writeCsv(rows);
        log('FATAL: recovery boot failed — the console likely needs manual launch. Aborting.');
        process.exit(2);
      }
      continue;
    }

    // bench
    const row = { name: v.name, status: 'benched', contended: 0, env: v.env.replace(/\n/g, ';') };
    try {
      await chatSimple('Say ok.', 8); // warmup
      row.contended = (await waitIdle()) ? 1 : 0;
      if (row.contended) log('  WARNING: console busy — bench will be contended');
      const db = await decodeBench();
      row.prose_tok_s = db.out.prose.tok_s; row.code_tok_s = db.out.code.tok_s;
      const dP = dMetrics(db.snaps.m0, db.snaps.m1), dC = dMetrics(db.snaps.m1, db.snaps.m2);
      row.prose_accept_pct = pct(dP.spec_decode_num_accepted_tokens_total, dP.spec_decode_num_draft_tokens_total);
      row.code_accept_pct = pct(dC.spec_decode_num_accepted_tokens_total, dC.spec_decode_num_draft_tokens_total);
      row.code_drafts = dC.spec_decode_num_draft_tokens_total; row.code_accepted = dC.spec_decode_num_accepted_tokens_total;
      const pb = await prefillBench();
      row.prefill_tok_s = pb.prefill_tok_s; row.prefill_n = pb.prefill_n;
      row.prefill_cached = pb.d.prompt_tokens_cached_total;
      row.small_decode_tok_s = pb.small_decode_tok_s;
      fs.writeFileSync(`${LOGDIR}/${v.name}.json`, JSON.stringify({ row, db, pb }, null, 1));
      log(`  ${v.name}: prose ${row.prose_tok_s} code ${row.code_tok_s} prefill ${row.prefill_tok_s} tok/s | accept prose ${row.prose_accept_pct}% code ${row.code_accept_pct}%`);
    } catch (e) {
      row.status = 'bench-failed'; row.note = e.message.slice(0, 200);
      log('  BENCH FAILED:', e.message.slice(0, 200));
    }
    rows.push(row); pending = row; writeCsv(rows);
  }

  // final flush: stop to harvest the last variant's session, restore base, leave running
  log('=== final: flush last variant stats, restore base env ===');
  let stats = null;
  try { stats = await stopAndFetch(pending.name); } catch (e) { pending.fetch_error = e.message; }
  if (stats) { Object.assign(pending, stats); if (MODE !== 'smoke') pending.confirmed = confirmVariant(V[V.length - 1].name, stats); pending.status = 'done'; }
  writeCsv(rows);
  try {
    await pushEnv(baseEnv, 'base-restore');
    await mgrLaunch();
    if (!(await waitUp())) throw new Error('final boot failed');
    log('server left running on base env');
  } catch (e) {
    log('FATAL: final restore/boot failed — manual launch may be needed:', e.message);
    writeCsv(rows);
    process.exit(2);
  }
  log('CAMPAIGN COMPLETE. rows:', rows.length, '-> ', CSV);
}

main().catch((e) => { console.error('CAMPAIGN ERROR:', e); process.exit(1); });
