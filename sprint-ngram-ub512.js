'use strict';
// ngram re-tune sprint under the adopted -b 512 -ub 512 production config (2026-12-11).
// Levers 3+4: confirm the two ub256-sprint candidates (n-match 16, n-max 160) with the
// pre-registered protocol - 2 runs each + depth-proper gates + real ~63k agent-turn bench -
// and re-sweep n-min under the new ub512 batch shape (all ngram values were tuned under
// ub128/256; ub512 changed prefill economics).
// Variants: base512 (same-session baseline), nmin24, nmatch16 (+run2), nmax160 (+run2).
// Agent-turn bench (agent-turn.js, ~63k prefix) runs on base512, nmatch16, nmax160.
// Flow per variant: push args -> quit -> launch -> boot check -> smoke -> shallow
// + prefill + depth-proper benches -> draft-position telemetry -> CSV row.
// Final: production args restored (content-verified) + regression battery
// (391/toolcall/vision).
// Usage: node sprint-ngram-ub512.js
const fs = require('fs');
const { spawn } = require('child_process');

const MGR = 'http://192.168.1.44:8888';
const API = 'http://192.168.1.44:8081';
const DIR = 'D:/AIProjects/PS5LM';
const LOGDIR = DIR + '/variant-logs';
const CSV = DIR + '/sprint-ngram-ub512-results.csv';
fs.mkdirSync(LOGDIR, { recursive: true });

const P_ARGS = '/data/PS5LM/app-args.txt';
const P_ELF = '/data/PS5LM/launch-PPSA99575.elf';
const PROD_LOCAL = DIR + '/qwen4-app-args.ub512.txt'; // canonical local copy post-ub512 adoption (2026-12-11)

const T0 = Date.now();
const log = (...a) => console.log(`[${String(Math.round((Date.now() - T0) / 1000)).padStart(5)}s]`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const enc = encodeURIComponent;
const norm = (x) => x.replace(/\r\n/g, '\n');
const squash = (x) => norm(x).replace(/\s+$/, ''); // trailing-newline-tolerant compare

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
async function mgrList(dir) {
  return jjson(`${MGR}/api/list?path=${enc(dir)}`, {}, 20000);
}
async function mgrCreateQuit() {
  for (let attempt = 1; attempt <= 4; attempt++) {
    try { await jfetch(`${MGR}/api/text/create?path=${enc('/data/PS5LM')}&name=quit`, { method: 'POST' }); }
    catch (e) { log(`  quit create (try ${attempt}):`, e.message.slice(0, 100)); }
    const list = await mgrList('/data/PS5LM');
    if ((list.entries || []).some((e) => e.name === 'quit')) return;
    if (attempt < 4) { log(`  quit file not listed (try ${attempt}) - retrying`); await sleep(2500); }
  }
  throw new Error('quit file not present after create (4 tries)');
}
async function mgrDeleteQuit() {
  const t = await jfetch(`${MGR}/api/delete`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'paths=' + enc('/data/PS5LM/quit'),
  });
  log('  stale quit deleted:', t.slice(0, 80));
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
async function rawMetrics() { return jfetch(`${API}/metrics`, {}, 15000); }
function parseMetrics(t) {
  const m = {};
  for (const line of t.split('\n')) { const mt = line.match(/^llamacpp:(\S+)\s+(\S+)/); if (mt) m[mt[1]] = parseFloat(mt[2]); }
  return m;
}
async function metrics() { return parseMetrics(await rawMetrics()); }
const SPEC_KEYS = ['spec_decode_num_draft_tokens_total', 'spec_decode_num_accepted_tokens_total', 'spec_decode_num_drafts_total', 'prompt_tokens_total', 'prompt_tokens_cached_total', 'tokens_predicted_total'];
function dMetrics(a, b) { const o = {}; for (const k of SPEC_KEYS) o[k] = (b[k] || 0) - (a[k] || 0); return o; }
const pct = (acc, dr) => (dr ? +(100 * acc / dr).toFixed(1) : null);
// max draft position observed in per-position acceptance counters (cumulative since boot;
// fresh boot per variant => reflects this variant's benches). Cap => n-max-1 when exercised.
function draftPosMax(rawText) {
  let mx = -1;
  for (const m of rawText.matchAll(/spec_decode_num_accepted_tokens_per_pos_total\{position="(\d+)"\}/g)) {
    mx = Math.max(mx, parseInt(m[1], 10));
  }
  return mx;
}
async function chat(body, timeoutMs = 600000) {
  return jjson(`${API}/v1/chat/completions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, timeoutMs);
}
const chatSimple = (content, maxTokens) => chat({ model: 'x', messages: [{ role: 'user', content }], max_tokens: maxTokens, temperature: 0, chat_template_kwargs: { enable_thinking: false } });
async function waitIdle(maxMs = 90000) {
  const end = Date.now() + maxMs;
  while (Date.now() < end) {
    try { const s = await jjson(`${API}/slots`, {}, 10000); if (!(s || []).some((x) => x.is_processing)) return false; }
    catch { return false; }
    await sleep(5000);
  }
  return true;
}

// ---------------- benches (identical protocol to sprint-ub-nmax.js / ng-campaign.js) ----------------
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
    out[name] = { tok_s: j.timings ? +j.timings.predicted_per_second.toFixed(1) : null, n: j.timings ? j.timings.predicted_n : null, finish: j.choices && j.choices[0] ? j.choices[0].finish_reason : null };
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
  const m0 = await metrics();
  const j = await chatSimple(content, 8);
  await sleep(2000);
  const m1 = await metrics();
  return { prefill_tok_s: j.timings ? +j.timings.prompt_per_second.toFixed(1) : null, prefill_n: j.timings ? j.timings.prompt_n : null, small_decode_tok_s: j.timings && j.timings.predicted_per_second ? +j.timings.predicted_per_second.toFixed(1) : null, d: dMetrics(m0, m1) };
}
function agentTurn(label) {
  return new Promise((resolve, reject) => {
    const p = spawn('node', [DIR + '/agent-turn.js', label], { cwd: DIR });
    let err = '';
    p.stderr.on('data', (d) => { err += d; });
    p.stdout.on('data', (d) => process.stdout.write('  [agent] ' + d));
    p.on('close', (code) => {
      if (code !== 0) return reject(new Error('agent-turn exit ' + code + ': ' + err.slice(0, 200)));
      try { resolve(JSON.parse(fs.readFileSync(`${DIR}/bench/bench-agent-turn-${label}.json`, 'utf8'))); }
      catch (e) { reject(e); }
    });
  });
}
function depthProper(label) {
  return new Promise((resolve, reject) => {
    const p = spawn('node', [DIR + '/depth-proper.js', label], { cwd: DIR });
    let err = '';
    p.stderr.on('data', (d) => { err += d; });
    p.stdout.on('data', (d) => process.stdout.write('  [depth] ' + d));
    p.on('close', (code) => {
      if (code !== 0) return reject(new Error('depth-proper exit ' + code + ': ' + err.slice(0, 200)));
      try { resolve(JSON.parse(fs.readFileSync(`${DIR}/bench/bench-depth-proper-${label}.json`, 'utf8'))); }
      catch (e) { reject(e); }
    });
  });
}

// ---------------- args push ----------------
async function pushArgs(content, tag) {
  fs.writeFileSync(`${DIR}/sprint-ngram-args-${tag}.txt`, content);
  const { version } = await mgrGetText(P_ARGS);
  await mgrSaveText(P_ARGS, content, version);
  const back = (await mgrGetText(P_ARGS)).content;
  if (squash(back) !== squash(content)) throw new Error(`args readback mismatch for ${tag}`);
  log(`  args[${tag}] pushed+verified`);
}
async function stopServer() {
  if (!(await health())) { log('  app already down before quit (crashed?) - skipping quit create'); await waitDown(15000); return; }
  await mgrCreateQuit();
  if (!(await waitDown())) throw new Error('server did not end within 4 min');
  await sleep(3000);
  // §8 lesson: an unconsumed quit file kills the next launch. If the app died without
  // consuming it, delete it now.
  const list = await mgrList('/data/PS5LM');
  if ((list.entries || []).some((e) => e.name === 'quit')) { log('  WARNING: stale quit after app end'); await mgrDeleteQuit(); }
}
async function launchCheck(tag) {
  // pre-launch stale-quit guard (§8): a quit file present while the app is down is
  // consumed instantly by the next launch and ends it seconds after load_model starts.
  const list = await mgrList('/data/PS5LM');
  if ((list.entries || []).some((e) => e.name === 'quit')) { log('  WARNING: stale quit before launch - deleting'); await mgrDeleteQuit(); }
  await mgrLaunch();
  if (!(await waitUp())) throw new Error('server did not come up within 10 min');
  await sleep(3000);
  const app = (await mgrGetText('/data/PS5LM/app.log')).content;
  fs.writeFileSync(`${LOGDIR}/sprint-ngram-ub512-${tag}-boot.log`, app);
  if (/GGML_ASSERT|out of memory|ErrorOutOfDeviceMemory|failed to create|bad_alloc/.test(app)) throw new Error('error patterns in boot log');
  const badArg = (app.match(/unknown argument|invalid argument|error: invalid value/gi) || []).length;
  if (badArg) throw new Error('argument rejection in boot log');
  const hr = (app.match(/memory when ready:.*?pool free ([\d.]+) GiB/) || [])[1];
  log(`  booted ok, pool free @ready: ${hr || '?'} GiB`);
  return hr ? parseFloat(hr) : null;
}

// ---------------- CSV ----------------
const COLS = ['name', 'status', 'contended', 'headroom_ready_gib', 'prose_tok_s', 'code_tok_s', 'prefill_tok_s', 'prefill_n', 'depth_cold', 'depth_hot', 'depth_prefill_cold', 'prose_accept_pct', 'code_accept_pct', 'draft_pos_max', 'draft_pos_expected', 'agent_ttft_ms', 'agent_cached', 'agent_decode_tok_s', 'agent_prefill_tok_s', 'note'];
function writeCsv(rows) {
  const esc = (x) => { const s = x === undefined || x === null ? '' : String(x); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  fs.writeFileSync(CSV, COLS.map(esc).join(',') + '\n' + rows.map((r) => COLS.map((c) => esc(r[c])).join(',')).join('\n') + '\n');
}

// ---------------- main ----------------
async function main() {
  log('=== ngram re-tune sprint under -b 512 -ub 512 (2026-12-11) ===');
  const prodLocal = fs.readFileSync(PROD_LOCAL, 'utf8');
  const prodConsole = (await mgrGetText(P_ARGS)).content;
  if (squash(prodLocal) !== squash(prodConsole)) {
    log('FATAL: console app-args.txt differs from local canonical file (beyond trailing whitespace) - aborting, touching nothing');
    process.exit(2);
  }
  if (norm(prodLocal) !== norm(prodConsole)) {
    log(`NOTE: canonical-vs-console drift: local ${Buffer.byteLength(prodLocal)} B vs console ${Buffer.byteLength(prodConsole)} B (trailing newline only) - proceeding, console is source of truth`);
  }
  const prod = prodConsole;
  const eol = prod.includes('\r\n') ? '\r\n' : '\n';
  const ubMarker = '-ub' + eol + '512' + eol;
  const nminMarker = '--spec-ngram-mod-n-min' + eol + '32' + eol;
  const nmaxMarker = '--spec-ngram-mod-n-max' + eol + '128' + eol;
  if (!prod.includes(ubMarker)) { log('FATAL: -ub 512 marker not found in production args'); process.exit(2); }
  if (!prod.includes(nminMarker)) { log('FATAL: n-min 32 marker not found in production args'); process.exit(2); }
  if (!prod.includes(nmaxMarker)) { log('FATAL: n-max 128 marker not found in production args'); process.exit(2); }
  log(`production args verified (${Buffer.byteLength(prod)} bytes, eol=${eol === '\r\n' ? 'CRLF' : 'LF'})`);

  const replace = (s, marker, repl) => { if (!s.includes(marker)) throw new Error('marker missing: ' + marker.split(eol)[0]); return s.replace(marker, repl); };
  const variants = [
    { name: 'base512', content: prod, expPos: 127, agent: true, desc: 'same-session baseline (production args unchanged: ub512 + ngram 32/128)' },
    { name: 'nmin24', content: replace(prod, nminMarker, '--spec-ngram-mod-n-min' + eol + '24' + eol), expPos: 127, desc: 'n-min 32 -> 24 (does the n-min 32 prose win persist under ub512?)' },
    { name: 'nmatch16', content: replace(prod, nmaxMarker, nmaxMarker + '--spec-ngram-mod-n-match' + eol + '16' + eol), expPos: 127, agent: true, desc: 'add --spec-ngram-mod-n-match 16 (candidate confirmation run 1)' },
    { name: 'nmatch16-r2', content: replace(prod, nmaxMarker, nmaxMarker + '--spec-ngram-mod-n-match' + eol + '16' + eol), expPos: 127, desc: 'n-match 16 confirmation run 2 (same args, re-bench)' },
    { name: 'nmax160', content: replace(prod, nmaxMarker, '--spec-ngram-mod-n-max' + eol + '160' + eol), expPos: 159, agent: true, desc: 'n-max 128 -> 160 (candidate confirmation run 1)' },
    { name: 'nmax160-r2', content: replace(prod, nmaxMarker, '--spec-ngram-mod-n-max' + eol + '160' + eol), expPos: 159, desc: 'n-max 160 confirmation run 2 (same args, re-bench)' },
  ];

  const rows = [];
  const base = { prose: null, code: null, cold: null, hot: null };
  for (const v of variants) {
    log(`=== variant ${v.name}: ${v.desc} ===`);
    const row = { name: v.name, status: 'benched', contended: 0, draft_pos_expected: v.expPos, note: '' };
    const notes = [];
    try { await pushArgs(v.content, v.name); } catch (e) { log('ARGS PUSH FAILED:', e.message); row.status = 'failed'; row.note = 'push: ' + e.message.slice(0, 150); rows.push(row); writeCsv(rows); continue; }
    try {
      await stopServer();
      row.headroom_ready_gib = await launchCheck(v.name);
      await chatSimple('Say ok.', 8);
      row.contended = (await waitIdle()) ? 1 : 0;
      if (row.contended) { log('  WARNING: console busy - contended bench'); notes.push('CONTENDED'); }
      if (row.headroom_ready_gib !== null && row.headroom_ready_gib < 0.75) notes.push('BELOW-FLOOR');
      const db = await decodeBench();
      row.prose_tok_s = db.out.prose.tok_s; row.code_tok_s = db.out.code.tok_s;
      const dP = dMetrics(db.snaps.m0, db.snaps.m1), dC = dMetrics(db.snaps.m1, db.snaps.m2);
      row.prose_accept_pct = pct(dP.spec_decode_num_accepted_tokens_total, dP.spec_decode_num_draft_tokens_total);
      row.code_accept_pct = pct(dC.spec_decode_num_accepted_tokens_total, dC.spec_decode_num_draft_tokens_total);
      const pb = await prefillBench();
      row.prefill_tok_s = pb.prefill_tok_s; row.prefill_n = pb.prefill_n;
      log(`  shallow: prose ${row.prose_tok_s} code ${row.code_tok_s} prefill2.5k ${row.prefill_tok_s} | accept P ${row.prose_accept_pct}% C ${row.code_accept_pct}%`);
      // telemetry: draft-position cap from per-position acceptance counters
      const rawM = await rawMetrics();
      row.draft_pos_max = draftPosMax(rawM);
      if (row.draft_pos_max > v.expPos) notes.push(`ARG-MISMATCH? pos ${row.draft_pos_max} > n-max-1 ${v.expPos}`);
      else if (row.draft_pos_max < v.expPos) notes.push(`pos ${row.draft_pos_max} < cap ${v.expPos} (drafts did not reach cap - informational)`);
      else log(`  telemetry: draft positions reach ${row.draft_pos_max} (= n-max ${v.expPos + 1} in effect)`);
      const dp = await depthProper(v.name);
      row.depth_cold = dp.samples[0].decode_tok_s;
      row.depth_hot = dp.samples[1].decode_tok_s;
      row.depth_prefill_cold = dp.samples[0].prefill_tok_s;
      log(`  depth: cold ${row.depth_cold} hot ${row.depth_hot} prefill40k ${row.depth_prefill_cold}`);
      if (v.agent) {
        const at = await agentTurn(v.name);
        row.agent_ttft_ms = at.B.ttft_ms; row.agent_cached = at.B.cached_n;
        row.agent_decode_tok_s = at.B.decode_tok_s; row.agent_prefill_tok_s = at.A.prefill_tok_s;
        log(`  agent-turn: A prefill ${row.agent_prefill_tok_s} tok/s | B ttft ${row.agent_ttft_ms} ms cached ${row.agent_cached} decode ${row.agent_decode_tok_s} tok/s`);
        notes.push(`AGENT ttft=${row.agent_ttft_ms}ms dec=${row.agent_decode_tok_s}`);
      }
      // gate notes vs same-session baseline (populated after base256 row)
      if (v.name !== 'base256' && base.cold !== null) {
        if (row.depth_cold !== null && row.depth_cold < base.cold - 1.0) notes.push('COLD-REGRESS');
        if (row.depth_hot !== null && row.depth_hot < base.hot - 1.0) notes.push('HOT-REGRESS');
        if (row.prose_tok_s !== null && base.prose !== null) {
          notes.push(row.prose_tok_s >= base.prose + 0.5 ? 'PROSE-UP' : (row.prose_tok_s <= base.prose - 0.5 ? 'PROSE-DOWN' : 'PROSE-FLAT'));
        }
      }
      if (v.name === 'base256') { base.prose = row.prose_tok_s; base.code = row.code_tok_s; base.cold = row.depth_cold; base.hot = row.depth_hot; }
      row.note = notes.join('; ');
      fs.writeFileSync(`${LOGDIR}/sprint-ngram-ub512-${v.name}.json`, JSON.stringify({ row, ts: new Date().toISOString(), db, pb, dp }, null, 1));
    } catch (e) {
      row.status = 'failed'; row.note = (row.note ? row.note + '; ' : '') + e.message.slice(0, 200);
      log(`  ${v.name} FAILED:`, row.note);
      // Crash-evidence capture (2026-12-11 handoff): llama.log + app.log truncate on every
      // boot, so the crashed boot's logs are lost the moment recovery relaunches. Grab both
      // BEFORE recovery. (Both n-match 16 crashed boots' logs were lost this way.)
      try {
        for (const [src, dst] of [['/data/PS5LM/llama.log', 'crash-llama.log'], ['/data/PS5LM/app.log', 'crash-app.log']]) {
          const t = await mgrGetText(src);
          fs.writeFileSync(`${LOGDIR}/sprint-ngram-ub512-${v.name}-${dst}`, t.content);
          log(`  captured crashed-boot ${dst} (${t.content.length} chars)`);
        }
      } catch (e3) { log('  crash-log capture failed:', e3.message.slice(0, 100)); }
      try { await pushArgs(prod, 'recover-' + v.name); await stopServer(); await launchCheck('recover-' + v.name); log('  recovery ok'); }
      catch (e2) { log('FATAL: recovery failed - manual launch needed:', e2.message); writeCsv(rows); process.exit(2); }
    }
    rows.push(row); writeCsv(rows);
  }

  // final: restore production, relaunch, regression battery
  log('=== final: restore production args + regression ===');
  try {
    await pushArgs(prod, 'prod-final');
    await stopServer();
    await launchCheck('prod-final');
  } catch (e) {
    log('FATAL: production restore failed:', e.message); writeCsv(rows); process.exit(2);
  }
  const back = (await mgrGetText(P_ARGS)).content;
  if (squash(back) !== squash(prod)) { log('FATAL: production readback mismatch after restore!'); writeCsv(rows); process.exit(2); }
  log(`production args restored and verified (console ${Buffer.byteLength(back)} B vs pushed ${Buffer.byteLength(prod)} B)`);
  const reg = { name: 'REGRESSION', status: 'benched' };
  try {
    const r391 = await chat(JSON.parse(fs.readFileSync(DIR + '/test-391.json', 'utf8')), 300000);
    reg.c391 = r391.choices && r391.choices[0] ? String(r391.choices[0].message.content).trim().slice(0, 10) : null;
    const rt = await chat(JSON.parse(fs.readFileSync(DIR + '/test-toolcall.json', 'utf8')), 300000);
    reg.tools = rt.choices && rt.choices[0] && rt.choices[0].message.tool_calls ? rt.choices[0].message.tool_calls[0].function.name : 'NONE';
    const rv = await chat(JSON.parse(fs.readFileSync(DIR + '/test-vision-request.json', 'utf8')), 300000);
    reg.vision = rv.choices && rv.choices[0] ? String(rv.choices[0].message.content).trim().slice(0, 30) : null;
    reg.status = (reg.c391 === '391' && reg.tools === 'get_weather' && /red/i.test(String(reg.vision))) ? 'passed' : 'CHECK-MANUALLY';
    log(`  regression: 391=${reg.c391} tools=${reg.tools} vision="${reg.vision}" -> ${reg.status}`);
  } catch (e) { reg.status = 'failed'; reg.note = e.message.slice(0, 200); log('  regression failed:', e.message); }
  rows.push(reg); writeCsv(rows);
  log('SPRINT COMPLETE ->', CSV);
}
main().catch((e) => { console.error('SPRINT ERROR:', e); process.exit(1); });
