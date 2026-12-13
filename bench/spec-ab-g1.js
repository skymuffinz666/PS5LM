'use strict';
// Lever #2: speculation A/B on G1 (zero rebuild; G1 reads /data/PS5LM/app-args.txt).
// Motivation: prod traffic (apr-llama.log, 2026-12-12) shows ngram-mod draft
// acceptance 0.0-13.3% - speculation contributes ~nothing on real traffic. MTP is a
// documented dead end (tuning findings section 4: 2.4x slower; ~858 MiB draft bank
// squeezes the MoE cache below the 5.7 GiB working set -> thrash; pool headroom
// cannot absorb it). Question: is ngram-mod NET-NEGATIVE (draft+verify overhead with
// ~4% acceptance)? Configs (G1, env.txt untouched = base 3 lines = G1 rollback shape):
//   A = prod args as-is (ngram-mod n-max 128, n-min 32)
//   B = spec removed (no --spec-type lines)
//   C = n-max 32 (shorter draft spans at low acceptance)
// Protocol: rounds r1 = A,B,C; r2 = C,B,A (order reversed vs drift); per sample:
// quiet window -> write app-args.txt -> restart G1 (launch-PPSA99575.elf) -> health +
// model check -> first-request guard -> fixed 4043-tok prompt + long-form ask
// (>=300 words, capped at 256 tok decode so ngram-mod n-min 32 activates) ->
// TTFT (stream first delta) + server-timed predicted tok/s + wall. Final state:
// original app-args.txt restored, G1 quit, APR production (PPSA99580) running.
// Run AFTER the knob sweep finishes (console ownership). Saves bench/spec-ab-g1.json.
const fs = require('fs');
const MGR = 'http://192.168.1.44:8888';
const API = 'http://192.168.1.44:8081';
const DIR = 'D:/AIProjects/PS5LM';
const G1_ELF = '/data/PS5LM/launch-PPSA99575.elf';
const APR_ELF = '/data/PS5LM/launch-apr-production.elf';
const G1_MODEL = '/data/PS5LM/models/Qwen4-35B-A3B-UD-IQ2_XXS-00001-of-00002.gguf';
const APR_MODEL = '/app0/models/Qwen4-35B-A3B-UD-IQ2_XXS-00001-of-00002.gguf';
const T0 = Date.now();
const log = (...a) => console.log(`[${String(Math.round((Date.now() - T0) / 1000)).padStart(4)}s]`, ...a);
const out = { ts: new Date().toISOString(), change: 'speculation A/B on G1 (ngram-mod vs off vs n-max 32)', samples: [] };
const save = () => fs.writeFileSync(`${DIR}/bench/spec-ab-g1.json`, JSON.stringify(out, null, 1));

// --- fixed prompt: identical construction to paired-apr-model.js / apr-knob-sweep.js ---
const WORDS = ('ability able about above across act add admit affect afford agree air allow almost alone along already also always among amount animal another answer appear area argue arm around arrive art article ask attention away ball bank base beautiful begin below benefit between billion bit body book born budget build business buy call camera campaign cancer candidate capital car career carry center century certain chair challenge chance change character charge check child choice choose church citizen city claim class clean clear client clock close coach cold collect college color come common community company compare computer concern condition conference confirm consider contain content continue control cool corner cost could count country course cover create credit crime cultural current customer cut damage danger dark data daughter dead deal death decide decision deep defense degree demand democracy describe design desire detail determine develop device die difference difficult dinner direct doctor dog door doubt draw dream drive drop dry during each early earth ease east easy edge education effort egg eight either electric strong street structure student study stuff style subject success sudden suffer summer sun supply support sure surface sweet system table talk tax teacher team technology television tell ten term terrible text than thank theory there thick thin thing think third those though thought thousand threat three through throw thus ticket time tiny tip tired title today together token tomorrow tone tonight too tool top topic total touch tour toward town track trade traditional training travel treat tree trip trouble true trust try turn twelve twenty type typical unable under understand union unit university upon use used useful user usual value various very view village visit voice vote wait walk wall want war watch water wave way weak weapon wear weather week weight welcome west western what when whether which while white whole whose wide wife wild will win wind window wine wing winner winter wish within without woman wonder wood word work world worry worth write yard year yellow yes yesterday yet you young your yourself').split(/\s+/);
const mkPrefix = (n) => { const w = []; for (let i = 0; i < n; i++) w.push(WORDS[(i * 7919) % WORDS.length]); return w.join(' '); };
const sys = 'You are a helpful coding agent. ' + mkPrefix(4000);
// SUSTAINED-DECODE prompt: ngram-mod (n-min 32) only starts drafting after ~32 generated
// tokens, so a one-word answer ("ready" -> ~2 tok) leaves speculation dormant and makes
// A/B/C indistinguishable (first run proved this: chars 5, pred rate from 2 tok = noise).
// This asks for >=300 words; max_tokens 256 caps it, guaranteeing ~256 tokens of decode
// for the draft+verify overhead to show up in predicted tok/s.
const reqBody = { model: 'x', messages: [{ role: 'system', content: sys }, { role: 'user', content: 'Write a detailed technical explanation of at least 300 words covering how transformer attention works, including query, key, and value vectors, multi-head attention, and positional encoding.' }], max_tokens: 256, temperature: 0, chat_template_kwargs: { enable_thinking: false } };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const enc = encodeURIComponent;
async function jfetch(url, opts = {}, t = 20000) {
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(t) });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url.slice(0, 80)}: ${text.slice(0, 150)}`);
  return text;
}
async function health() { try { return (await fetch(`${API}/health`, { signal: AbortSignal.timeout(4000) })).ok; } catch { return false; } }
async function modelId() { return (JSON.parse(await jfetch(`${API}/v1/models`))).data[0].id; }
async function metric(k) {
  const m = await jfetch(`${API}/metrics`);
  const l = m.split('\n').find((x) => x.startsWith(`llamacpp:${k} `));
  return l && l.split(' ')[1];
}
async function idle() {
  const slots = JSON.parse(await jfetch(`${API}/slots`));
  return slots.length === 1 && slots[0].is_processing === false &&
    (await metric('requests_processing')) === '0' && (await metric('requests_deferred')) === '0';
}
async function quietWindow(capMs = 600000) {
  const end = Date.now() + capMs;
  let since;
  for (;;) {
    if (await idle()) { since ??= Date.now(); if (Date.now() - since >= 20000) return true; }
    else since = undefined;
    if (Date.now() >= end) return false;
    await sleep(3000);
  }
}
async function uploadText(name, content) {
  const size = Buffer.byteLength(content);
  const prepBody = 'path=' + enc('/data/PS5LM') + '&src=' + enc(name) +
    '&total=' + size + '&count=1&rels=' + enc(name) + '&sizes=' + size + '&overwrite=1';
  const prep = JSON.parse(await jfetch(`${MGR}/api/upload/prepare`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: prepBody }));
  if (!prep.task_id) throw new Error('upload prepare failed: ' + name);
  await jfetch(`${MGR}/api/upload-file`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', 'X-WFM-Task-ID': String(prep.task_id), 'X-WFM-Path': enc('/data/PS5LM'), 'X-WFM-Rel': name, 'X-WFM-Size': String(size), 'X-WFM-Overwrite': '1' },
    body: content,
  }, 30000);
  await jfetch(`${MGR}/api/upload/finish?task_id=${prep.task_id}`, { method: 'POST' });
}
async function signalFile(name) { await jfetch(`${MGR}/api/text/create?path=${enc('/data/PS5LM')}&name=${name}`, { method: 'POST' }); }
async function removeSignal(name) {
  try { await jfetch(`${MGR}/api/delete`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `paths=${enc('/data/PS5LM/' + name)}` }); } catch (e) { if (!/not found/i.test(e.message)) throw e; }
}
async function quitAndWait(signal) {
  if (!await health()) { await removeSignal(signal); return; }
  await signalFile(signal);
  const end = Date.now() + 120000;
  while (Date.now() < end) { if (!await health()) break; await sleep(3000); }
  if (await health()) throw new Error(`title did not exit via ${signal}`);
  await sleep(3000);
  await removeSignal(signal);
}
async function launchAndWait(elf, expectedModel, tag) {
  const t = Date.now();
  await jfetch(`${MGR}/api/launch-elf`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `path=${enc(elf)}` }, 30000);
  const end = Date.now() + 600000;
  while (Date.now() < end) { if (await health()) break; await sleep(5000); }
  if (!await health()) throw new Error(`${tag}: no health after launch`);
  const model = await modelId();
  if (model !== expectedModel) throw new Error(`${tag}: wrong model ${model}`);
  await sleep(3000);
  return +((Date.now() - t) / 1000).toFixed(1);
}
// streaming request -> TTFT + decode rate; max_tokens 256 for a sustained-decode read.
// Rate source 1: server timings in the final chunk; fallback: usage.completion_tokens
// (stream_options.include_usage) over first-delta-to-end wall time.
async function timedStream(label) {
  const w0 = Date.now();
  const res = await fetch(`${API}/v1/chat/completions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...reqBody, stream: true, stream_options: { include_usage: true } }),
    signal: AbortSignal.timeout(300000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = ''; let ttftMs = null; let timings = null; let usage = null;
  let chunks = 0; let contentChars = 0; let firstDeltaTs = null;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let ix;
    while ((ix = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, ix).trim(); buf = buf.slice(ix + 1);
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (payload === '[DONE]') continue;
      let j; try { j = JSON.parse(payload); } catch { continue; }
      chunks++;
      const delta = j.choices && j.choices[0] && j.choices[0].delta;
      if (delta && delta.content) {
        contentChars += delta.content.length;
        if (ttftMs === null) { ttftMs = Date.now() - w0; firstDeltaTs = Date.now(); }
      }
      if (j.timings) timings = j.timings;
      if (j.usage) usage = j.usage;
    }
  }
  const endTs = Date.now();
  const wall = (endTs - w0) / 1000;
  let predTokS = timings && timings.predicted_ms ? +(timings.predicted_n / (timings.predicted_ms / 1000)).toFixed(2) : null;
  let rateSource = 'server-timings';
  if (predTokS == null && usage && usage.completion_tokens && firstDeltaTs && endTs > firstDeltaTs) {
    predTokS = +(usage.completion_tokens / ((endTs - firstDeltaTs) / 1000)).toFixed(2);
    rateSource = 'usage/wall';
  }
  log(`${label}: ttft ${ttftMs}ms wall ${wall.toFixed(1)}s pred ${predTokS ?? '?'} tok/s (${rateSource}) chars ${contentChars}`);
  if (ttftMs === null) throw new Error(`${label}: no first token`);
  return { ttft_ms: ttftMs, wall_s: +wall.toFixed(2), pred_tok_s: predTokS, rate_source: rateSource, server_timings: timings, usage, content_chars: contentChars };
}

// G1 args: captured 2026-12-12 from /data/PS5LM/app-args.txt (one token per line)
const ARGS_A = `-m
${G1_MODEL}
--mmproj
/data/PS5LM/models/mmproj-F16.gguf
-ngl
999
-fit
off
-lm
none
-lzm
off
--moe-stream
--moe-cache-mib
7168
-c
69632
-fa
on
-ctk
q8_0
-ctv
q4_0
-b
512
-ub
512
--spec-type
ngram-mod
--spec-ngram-mod-n-max
128
--spec-ngram-mod-n-min
32
-np
1
-ctxcp
1
-cram
0
--host
0.0.0.0
--port
8081
`;
const ARGS_B = ARGS_A.replace('--spec-type\nngram-mod\n--spec-ngram-mod-n-max\n128\n--spec-ngram-mod-n-min\n32\n', '');
const ARGS_C = ARGS_A.replace('--spec-ngram-mod-n-max\n128', '--spec-ngram-mod-n-max\n32');

const CONFS = [
  { name: 'A-ngram128', args: ARGS_A },
  { name: 'B-spec-off', args: ARGS_B },
  { name: 'C-ngram32', args: ARGS_C },
];

async function g1Sample(round, conf) {
  await uploadText('app-args.txt', conf.args);
  // Stop any running G1 so the args just uploaded are loaded at the next boot.
  // Without this, launchAndWait sees the still-running instance's /health=true and
  // returns immediately -> stale-args / double-launch. Re-confirm idle right before
  // stopping (never quit a running request); mirrors the knob sweep's restartApr.
  if (await health()) {
    const running = await modelId();
    if (running !== G1_MODEL) throw new Error(`unexpected running model ${running}; expected G1`);
    if (!await idle()) throw new Error('console busy before stop; sample skipped');
    await quitAndWait('quit');
  }
  const bootS = await launchAndWait(G1_ELF, G1_MODEL, `${conf.name} r${round}`);
  // first-request guard (same safety rule as the knob sweep): never quit a running
  // request; wait for idle, retry once, else skip.
  for (let attempt = 1; attempt <= 2; attempt++) {
    if ((await metric('prompt_tokens_total')) === '0') break;
    log(`  ${conf.name} r${round}: user request first (attempt ${attempt}); waiting for idle`);
    const wEnd = Date.now() + 600000;
    let quiet = false;
    while (Date.now() < wEnd) { if (await idle()) { quiet = true; break; } await sleep(3000); }
    if (!quiet) throw new Error('console stayed busy 10 min; sample skipped');
    if (attempt === 2) throw new Error('user activity persists after idle retry; sample skipped');
    await quitAndWait('quit');
    await launchAndWait(G1_ELF, G1_MODEL, `${conf.name} r${round} retry`);
  }
  const m = await timedStream(`${conf.name} r${round} (G1 boot ${bootS}s)`);
  return { config: conf.name, round, boot_s: bootS, ...m };
}

(async () => {
  fs.writeFileSync(`${DIR}/bench/spec-ab-g1.log`, `spec A/B on G1 start ${out.ts}\n`);
  let originalArgs = null;
  try {
    // Pre-state: APR production healthy (sweep's final state); G1 not running.
    if (!(await health()) || (await modelId()) !== APR_MODEL) throw new Error('start: expected APR production healthy');
    originalArgs = await jfetch(`${MGR}/api/text?path=${enc('/data/PS5LM/app-args.txt')}`, {}, 15000);
    out.original_args = originalArgs;
    if (originalArgs.trim() !== ARGS_A.trim()) throw new Error('app-args.txt changed since capture; re-capture required before running');

    await quitAndWait('apr-quit');
    out.g1_boot_s = await launchAndWait(G1_ELF, G1_MODEL, 'initial-G1');
    log('G1 up; running rounds');

    for (const round of [1, 2]) {
      const order = round === 1 ? CONFS : [...CONFS].reverse();
      for (const conf of order) {
        if (!await quietWindow()) {
          log(`${conf.name} r${round}: SKIPPED (no quiet window in 10 min)`);
          out.samples.push({ config: conf.name, round, skipped: 'busy' });
          save(); continue;
        }
        log(`=== round ${round} ${conf.name} ===`);
        try {
          const s = await g1Sample(round, conf);
          out.samples.push(s);
        } catch (e) {
          out.samples.push({ config: conf.name, round, error: e.message });
          log(`  -> ERROR: ${e.message}`);
        }
        save();
      }
    }

    // verdict: per-config pred tok/s + ttft means
    const byConf = {};
    for (const s of out.samples) { if (s.pred_tok_s == null) continue; (byConf[s.config] ??= []).push(s); }
    out.results = {};
    for (const [name, ss] of Object.entries(byConf)) {
      out.results[name] = {
        pred_tok_s: ss.map((s) => s.pred_tok_s), ttft_ms: ss.map((s) => s.ttft_ms),
        mean_pred: +(ss.reduce((a, s) => a + s.pred_tok_s, 0) / ss.length).toFixed(2),
      };
    }
    const a = out.results['A-ngram128'], b = out.results['B-spec-off'], c = out.results['C-ngram32'];
    out.verdict = [];
    if (a && b) out.verdict.push(`spec off vs ngram128: ${(b.mean_pred - a.mean_pred).toFixed(2)} tok/s`);
    if (a && c) out.verdict.push(`ngram32 vs ngram128: ${(c.mean_pred - a.mean_pred).toFixed(2)} tok/s`);
    log(out.verdict.join(' | ') || 'insufficient samples');

    // --- restore: original args, quit G1, APR production back up ---
    await uploadText('app-args.txt', originalArgs);
    await quitAndWait('quit');
    out.apr_boot_s = await launchAndWait(APR_ELF, APR_MODEL, 'final-APR');
    out.final_state = (await health()) && (await modelId()) === APR_MODEL ? 'APR production running; app-args.txt restored' : 'RESTORE VERIFY FAILED';
    log(`final: ${out.final_state}`);
    save();
    console.log('\n================ SPEC A/B ON G1 ================');
    for (const [name, r] of Object.entries(out.results)) {
      console.log(`${name.padEnd(12)} pred ${r.pred_tok_s.join(' / ')} tok/s (mean ${r.mean_pred})  ttft ${r.ttft_ms.join(' / ')} ms`);
    }
    console.log(out.verdict.join('\n') || 'insufficient samples');
    log('saved bench/spec-ab-g1.json');
  } catch (e) {
    out.fatal = e.message;
    console.error('FATAL', e.message);
    try {
      if (originalArgs) await uploadText('app-args.txt', originalArgs);
      if (await health()) {
        const id = await modelId();
        if (id === G1_MODEL) { if (await quietWindow()) await quitAndWait('quit'); }
        else if (id !== APR_MODEL) throw new Error(`unknown server model ${id}`);
      }
      if (!(await health()) || (await modelId()) !== APR_MODEL) await launchAndWait(APR_ELF, APR_MODEL, 'fatal-recovery');
      out.final_state = `APR production restored after fatal: ${e.message}`;
    } catch (e2) { out.final_state = `RECOVERY FAILED: ${e2.message}`; }
    save();
    process.exit(1);
  }
})().catch((e) => { console.error('FATAL', e.message); out.fatal = e.message; save(); process.exit(1); });