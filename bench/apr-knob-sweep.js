'use strict';
// APR engine knob sweep, phase 1 (env-only, zero rebuilds; prod title PPSA99580).
// Motivation: ~17 engine knobs exist (llama-model.cpp init()); the old "knobs = no gain"
// verdict (experiment #3) was measured with the engine INERT - invalid. Defaults from
// source: sync_mib=24 [4..128], pf_mib=36 [0..64], pf_banks=4 [1..6 = MAX_PF_BANKS], copy_threads=4 [1..6],
// pf_k=1 [0..16], merge_gap=0 [0..1024 KiB], pipeline/pf_post_sync/copy_nt=false,
// prio/pf_pf clamped [1..6], pf_prefill_k=12, pf_pre_copy_us=0.
// Telemetry context (2026-12-12 prod): pf_hit only ~7.4%, apr_sync degrading
// 2930 -> 1733 MiB/s cumulative, copier ~700 ms. Sweep targets the fill path.
// Protocol: 10 configs x 2 interleaved rounds; per sample: quiet window (20 s idle,
// 10 min cap, busy-skip on timeout) -> upload env -> apr-quit -> launch
// launch-apr-production.elf -> health -> FIRST-REQUEST GUARD (prompt_tokens_total==0,
// one retry) -> verify engine report (ACTIVE 2/2 + knob-visible values) -> cold fixed
// 4043-tok prompt TTFT (stream first-delta) -> apr-cumul telemetry snapshot.
// Verdict: per-config mean TTFT + delta vs base mean; base r1-vs-r2 drift gauge;
// winner iff mean delta < -100 ms AND every sample < base mean + 200 ms. Adoption is
// a separate decision. Final state: base env restored + APR production running.
// Fatal recovery: restore base env + ensure APR production up. Saves bench/apr-knob-sweep.json.
const fs = require('fs');
const MGR = 'http://192.168.1.44:8888';
const API = 'http://192.168.1.44:8081';
const DIR = 'D:/AIProjects/PS5LM';
const APR_ELF = '/data/PS5LM/launch-apr-production.elf';
const APR_MODEL = '/app0/models/Qwen4-35B-A3B-UD-IQ2_XXS-00001-of-00002.gguf';
const BASE_ENV = 'LLAMA_COMPACT_KPOOL=1\nLLAMA_PREAD_THREADS=4\nLLAMA_MOE_SPAN_GAP=1\n';
const T0 = Date.now();
const log = (...a) => console.log(`[${String(Math.round((Date.now() - T0) / 1000)).padStart(4)}s]`, ...a);
const out = {
  ts: new Date().toISOString(), change: 'APR engine knob sweep phase 1',
  defaults: { sync_mib: 24, pf_mib: 36, pf_banks: 4, copy_threads: 4, pf_k: 1, merge_gap_kib: 0, pipeline: false, pf_post_sync: false, copy_nt: false },
  configs: [], samples: [],
};
const save = () => fs.writeFileSync(`${DIR}/bench/apr-knob-sweep.json`, JSON.stringify(out, null, 1));

// --- fixed prompt: identical construction to paired-apr-model.js / k6a-sweep.js ---
const WORDS = ('ability able about above across act add admit affect afford agree air allow almost alone along already also always among amount animal another answer appear area argue arm around arrive art article ask attention away ball bank base beautiful begin below benefit between billion bit body book born budget build business buy call camera campaign cancer candidate capital car career carry center century certain chair challenge chance change character charge check child choice choose church citizen city claim class clean clear client clock close coach cold collect college color come common community company compare computer concern condition conference confirm consider contain content continue control cool corner cost could count country course cover create credit crime cultural current customer cut damage danger dark data daughter dead deal death decide decision deep defense degree demand democracy describe design desire detail determine develop device die difference difficult dinner direct doctor dog door doubt draw dream drive drop dry during each early earth ease east easy edge education effort egg eight either electric strong street structure student study stuff style subject success sudden suffer summer sun supply support sure surface sweet system table talk tax teacher team technology television tell ten term terrible text than thank theory there thick thin thing think third those though thought thousand threat three through throw thus ticket time tiny tip tired title today together token tomorrow tone tonight too tool top topic total touch tour toward town track trade traditional training travel treat tree trip trouble true trust try turn twelve twenty type typical unable under understand union unit university upon use used useful user usual value various very view village visit voice vote wait walk wall want war watch water wave way weak weapon wear weather week weight welcome west western what when whether which while white whole whose wide wife wild will win wind window wine wing winner winter wish within without woman wonder wood word work world worry worth write yard year yellow yes yesterday yet you young your yourself').split(/\s+/);
const mkPrefix = (n) => { const w = []; for (let i = 0; i < n; i++) w.push(WORDS[(i * 7919) % WORDS.length]); return w.join(' '); };
const sys = 'You are a helpful coding agent. ' + mkPrefix(4000);
const reqBody = { model: 'x', messages: [{ role: 'system', content: sys }, { role: 'user', content: 'Reply with exactly one word: ready.' }], max_tokens: 8, temperature: 0, chat_template_kwargs: { enable_thinking: false } };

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

async function uploadEnv(content) {
  const size = Buffer.byteLength(content);
  const prepBody = 'path=' + enc('/data/PS5LM') + '&src=' + enc('env.txt') +
    '&total=' + size + '&count=1&rels=' + enc('env.txt') + '&sizes=' + size + '&overwrite=1';
  const prep = JSON.parse(await jfetch(`${MGR}/api/upload/prepare`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: prepBody }));
  if (!prep.task_id) throw new Error('upload prepare failed');
  await jfetch(`${MGR}/api/upload-file`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', 'X-WFM-Task-ID': String(prep.task_id), 'X-WFM-Path': enc('/data/PS5LM'), 'X-WFM-Rel': 'env.txt', 'X-WFM-Size': String(size), 'X-WFM-Overwrite': '1' },
    body: content,
  }, 30000);
  await jfetch(`${MGR}/api/upload/finish?task_id=${prep.task_id}`, { method: 'POST' });
}
async function readEnv() { return jfetch(`${MGR}/api/text?path=${enc('/data/PS5LM/env.txt')}`, {}, 15000); }

async function engineReport() {
  const list = JSON.parse(await jfetch(`${MGR}/api/list?path=${enc('/data/PS5LM')}`));
  const f = (list.entries || []).map((e) => e.name).find((n) => /-engine\.txt$/.test(n));
  if (!f) throw new Error('no engine report found');
  const txt = await jfetch(`${MGR}/api/text?path=${enc('/data/PS5LM/' + f)}`, {}, 15000);
  const num = (re) => { const m = txt.match(re); return m ? +m[1] : null; };
  return {
    file: f, raw: txt.trim().split('\n').slice(-3).join(' | '),
    resolved: num(/n_resolved=(\d+)/), active: /VERDICT: ACTIVE/.test(txt),
    sync_mib: /sync=(\d+) MiB/.exec(txt)?.[1] ?? null,
    pf_mib: num(/pf=(\d+) MiB/), pf_banks: num(/x(\d+) banks/), copy_threads: num(/copy_threads=(\d+)/),
    wave_rc: num(/wave rc=(\d+)/),
  };
}
async function cumul() {
  const txt = await jfetch(`${MGR}/api/text?path=${enc('/data/PS5LM/apr-llama.log')}`, {}, 30000);
  const lines = txt.split('\n').filter((l) => l.includes('apr-cumul'));
  const last = lines[lines.length - 1] || '';
  const num = (re) => { const m = last.match(re); return m ? +m[1] : null; };
  return {
    n: lines.length,
    pf_hit_pct: num(/\(([\d.]+)%/), pf_mib: num(/([\d.]+)\/[\d.]+ MiB\)/),
    pf_sub: num(/pf_sub (\d+)/), pf_skip: num(/pf_skip (\d+)/),
    apr_sync_ms: num(/apr_sync ([\d.]+) ms/), sync_mibs: num(/\(([\d.]+) MiB\/s\)/),
    copier_ms: num(/copier ([\d.]+) ms/),
  };
}

async function restartApr() {
  if (await health()) {
    try { await jfetch(`${MGR}/api/text/create?path=${enc('/data/PS5LM')}&name=apr-quit`, { method: 'POST' }); } catch {}
    const end = Date.now() + 120000;
    while (Date.now() < end) { if (!(await health())) break; await sleep(3000); }
    if (await health()) throw new Error('title did not exit via apr-quit');
    await sleep(3000);
    try { await jfetch(`${MGR}/api/delete`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'paths=' + enc('/data/PS5LM/apr-quit') }); } catch {}
  }
  const tLaunch = Date.now();
  await jfetch(`${MGR}/api/launch-elf`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'path=' + enc(APR_ELF) }, 30000);
  const end = Date.now() + 600000;
  while (Date.now() < end) { if (await health()) break; await sleep(5000); }
  if (!(await health())) throw new Error('no health after launch');
  if ((await modelId()) !== APR_MODEL) throw new Error('wrong model after launch: ' + (await modelId()));
  await sleep(3000);
  return +((Date.now() - tLaunch) / 1000).toFixed(1);
}

// streaming request -> true TTFT (first content delta); identical to paired-apr-model.js
async function timedStream(label) {
  const w0 = Date.now();
  const res = await fetch(`${API}/v1/chat/completions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...reqBody, stream: true }), signal: AbortSignal.timeout(120000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = ''; let ttftMs = null;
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
      const delta = j.choices && j.choices[0] && j.choices[0].delta;
      if (ttftMs === null && delta && delta.content) ttftMs = Date.now() - w0;
    }
  }
  log(`${label}: ttft ${ttftMs}ms`);
  if (ttftMs === null) throw new Error(`${label}: no first token`);
  return ttftMs;
}

const CONFS = [
  { name: 'base', env: '' },
  { name: 'sync48', env: 'LLAMA_APR_SYNC_MIB=48', check: (r) => r.sync_mib === '48' },
  { name: 'pf64', env: 'LLAMA_APR_PF_MIB=64', check: (r) => r.pf_mib === 64 },
  { name: 'banks6', env: 'LLAMA_APR_PF_BANKS=6', check: (r) => r.pf_banks === 6 }, // MAX_PF_BANKS=6: 2 MiB cmd pool = 2 sync + 6 pf x 256 KiB slots
  { name: 'copy6', env: 'LLAMA_APR_COPY_THREADS=6', check: (r) => r.copy_threads === 6 },
  { name: 'prefetch4', env: 'LLAMA_APR_PREFETCH_K=4' },
  { name: 'merge1', env: 'LLAMA_APR_MERGE_GAP_KIB=1' },
  { name: 'pipe1', env: 'LLAMA_APR_PIPELINE=1' },
  { name: 'postsync1', env: 'LLAMA_APR_PF_POST_SYNC=1' },
  { name: 'copynt1', env: 'LLAMA_APR_COPY_NT=1' },
];

async function runSample(round, conf) {
  const content = BASE_ENV + (conf.env ? conf.env + '\n' : '') + '\n';
  await uploadEnv(content);
  const bootS = await restartApr();
  // first-request guard: our request must be the first after boot. If a user
  // request beat us, wait for idle, then reboot once more (never quit a
  // running request); persistent activity or a still-busy console skips it.
  for (let attempt = 1; attempt <= 2; attempt++) {
    if ((await metric('prompt_tokens_total')) === '0') break;
    log(`  ${conf.name} r${round}: user request first (attempt ${attempt}); waiting for idle`);
    const wEnd = Date.now() + 600000;
    let quiet = false;
    while (Date.now() < wEnd) { if (await idle()) { quiet = true; break; } await sleep(3000); }
    if (!quiet) throw new Error('console stayed busy 10 min; sample skipped');
    if (attempt === 2) throw new Error('user activity persists after idle retry; sample skipped');
    await restartApr();
  }
  const rep = await engineReport();
  if (!rep.active || rep.resolved !== 2) throw new Error(`engine not ACTIVE 2/2: ${rep.raw}`);
  if (conf.check && !conf.check(rep)) throw new Error(`env not applied: ${conf.name} report ${rep.raw}`);
  const ttft = await timedStream(`${conf.name} r${round} (boot ${bootS}s)`);
  // apr-cumul can lag the fresh post-boot log; bounded retry so telemetry lands.
  let cumAfter = await cumul();
  for (let i = 0; i < 3 && cumAfter.n === 0; i++) { await sleep(5000); cumAfter = await cumul(); }
  return {
    config: conf.name, round, boot_s: bootS, ttft_ms: ttft,
    report: { sync_mib: rep.sync_mib, pf_mib: rep.pf_mib, pf_banks: rep.pf_banks, copy_threads: rep.copy_threads, wave_rc: rep.wave_rc },
    cumul_after: cumAfter,
  };
}

(async () => {
  fs.writeFileSync(`${DIR}/bench/apr-knob-sweep.log`, `APR knob sweep phase 1 start ${out.ts}\n`);
  try {
    // Start state: self-heal - if production is down or the wrong title is up,
    // restore base env and launch APR production (wrong-title case waits for an
    // idle window first; never quit a running request).
    if (!(await health())) {
      log('start: production down; restoring base env + launching APR production');
      await uploadEnv(BASE_ENV);
      await restartApr();
    } else if ((await modelId()) !== APR_MODEL) {
      log(`start: wrong title running (${await modelId()}); waiting for idle window`);
      if (!await quietWindow(1800000)) throw new Error('start: wrong title running and console busy');
      await uploadEnv(BASE_ENV);
      await restartApr();
    }
    const env0 = await readEnv();
    out.start_env = env0;
    log(`start state ok; env.txt = ${JSON.stringify(env0)}`);

    for (const round of [1, 2]) {
      for (const conf of CONFS) {
        if (!await quietWindow()) {
          log(`${conf.name} r${round}: SKIPPED (no quiet window in 10 min)`);
          out.samples.push({ config: conf.name, round, skipped: 'busy' });
          save(); continue;
        }
        log(`=== round ${round} ${conf.name}${conf.env ? ' (' + conf.env + ')' : ''} ===`);
        try {
          const s = await runSample(round, conf);
          out.samples.push(s);
          log(`  -> ttft ${s.ttft_ms} ms, pf_hit ${s.cumul_after.pf_hit_pct}%, sync ${s.cumul_after.apr_sync_ms} ms @ ${s.cumul_after.sync_mibs} MiB/s`);
        } catch (e) {
          out.samples.push({ config: conf.name, round, error: e.message });
          log(`  -> ERROR: ${e.message}`);
        }
        save();
      }
    }

    // --- verdict ---
    const byConf = {};
    for (const s of out.samples) {
      if (s.ttft_ms == null) continue;
      (byConf[s.config] ??= []).push(s.ttft_ms);
    }
    const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
    const baseSamples = byConf.base || [];
    const baseMean = baseSamples.length ? mean(baseSamples) : null;
    out.results = {};
    for (const [name, ts] of Object.entries(byConf)) {
      const r = { samples: ts, mean: +mean(ts).toFixed(1) };
      if (baseMean != null && name !== 'base') {
        r.delta_vs_base = +(mean(ts) - baseMean).toFixed(1);
        r.winner = r.delta_vs_base < -100 && ts.every((t) => t < baseMean + 200);
      }
      out.results[name] = r;
    }
    if (baseSamples.length === 2) out.base_drift_ms = Math.abs(baseSamples[0] - baseSamples[1]);
    const winners = Object.entries(out.results).filter(([, r]) => r.winner).map(([n]) => n);
    out.verdict = baseMean == null ? 'NO BASE SAMPLES' :
      winners.length ? `WINNERS: ${winners.join(', ')}` : 'no config beats base beyond -100 ms';
    log(out.verdict);

    // --- restore: base env (safe anytime, only affects next boot) +
    // production up (idle-window enforced; never quit a running request) ---
    await uploadEnv(BASE_ENV);
    if (!(await health())) {
      await restartApr(); // down: launching is always safe
    } else if ((await modelId()) !== APR_MODEL || !(await engineReport()).active) {
      if (!await quietWindow(1800000)) log('restore: still busy after 30 min; leaving running instance alone');
      else await restartApr();
    }
    const envEnd = await readEnv();
    out.final_env = envEnd;
    out.final_state = (await health()) && (await modelId()) === APR_MODEL ? 'APR production running, base env restored' : 'RESTORE VERIFY FAILED';
    log(`final: ${out.final_state}; env.txt = ${JSON.stringify(envEnd)}`);
    save();
    console.log('\n================ APR KNOB SWEEP PHASE 1 ================');
    for (const [name, r] of Object.entries(out.results)) {
      console.log(`${name.padEnd(12)} ${r.samples.join(' / ').padEnd(24)} mean ${r.mean}${r.delta_vs_base != null ? `  delta ${r.delta_vs_base > 0 ? '+' : ''}${r.delta_vs_base} ms${r.winner ? '  ** WINNER **' : ''}` : ''}`);
    }
    if (out.base_drift_ms != null) console.log(`base drift r1-vs-r2: ${out.base_drift_ms} ms`);
    console.log(`VERDICT: ${out.verdict}`);
    log('saved bench/apr-knob-sweep.json');
  } catch (e) {
    out.fatal = e.message;
    console.error('FATAL', e.message);
    try {
      await uploadEnv(BASE_ENV);
      if (!(await health()) || (await modelId()) !== APR_MODEL) await restartApr();
      out.final_state = `APR production restored after fatal: ${e.message}`;
    } catch (e2) { out.final_state = `RECOVERY FAILED: ${e2.message}`; }
    save();
    process.exit(1);
  }
})().catch((e) => { console.error('FATAL', e.message); out.fatal = e.message; save(); process.exit(1); });