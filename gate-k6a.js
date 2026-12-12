'use strict';
// k6a gate: LLAMA_PREAD_THREADS=4 (env-only change, zero rebuild, k1 eboot f308a502...).
// Sweep evidence (bench/k6a-sweep.json): N=4 cold TTFT 16034/15849 ms vs N=8 control 17359/17234
// (baseline k1: 17608/17095) -> -1.36 s avg (-7.8%), no distribution overlap.
// Phases: snapshot env -> stage env(N=4) -> restart -> verify env -> pool-free@ready ->
//   cold TTFT (primary criterion, first request on fresh boot) -> battery reg,prefill ->
//   screen fresh -> screen warm -> verdict.
// Criteria (no-regression, k1/k5 pattern): reg PASS + prefill>=82 + fresh-hot>=31.5 + warm>=38.5
//   + fresh-cold>=24.3 + cold TTFT<=16400 ms (primary: >=0.9 s better than the 17324 ms baseline avg)
//   + pool free@ready >= 0.75 GiB.
// ADOPT -> env.txt keeps PREAD_THREADS=4. REJECT -> restore env.txt to k1 + restart.
const fs = require('fs');
const { spawnSync } = require('child_process');
const MGR = 'http://192.168.1.44:8888';
const API = 'http://192.168.1.44:8081';
const P_ELF = '/data/PS5LM/launch-PPSA99575.elf';
const DIR = 'D:/AIProjects/PS5LM';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const enc = encodeURIComponent;

// --- fixed prompt: IDENTICAL construction to k6a-sweep.js / cold-prefill-probe.js ---
const WORDS = ('ability able about above across act add admit affect afford agree air allow almost alone along already also always among amount animal another answer appear area argue arm around arrive art article ask attention away ball bank base beautiful begin below benefit between billion bit body book born budget build business buy call camera campaign cancer candidate capital car career carry center century certain chair challenge chance change character charge check child choice choose church citizen city claim class clean clear client clock close coach cold collect college color come common community company compare computer concern condition conference confirm consider contain content continue control cool corner cost could count country course cover create credit crime cultural current customer cut damage danger dark data daughter dead deal death decide decision deep defense degree demand democracy describe design desire detail determine develop device die difference difficult dinner direct doctor dog door doubt draw dream drive drop dry during each early earth ease east easy edge education effort egg eight either electric strong street structure student study stuff style subject success sudden suffer summer sun supply support sure surface sweet system table talk tax teacher team technology television tell ten term terrible text than thank theory there thick thin thing think third those though thought thousand threat three through throw thus ticket time tiny tip tired title today together token tomorrow tone tonight too tool top topic total touch tour toward town track trade traditional training travel treat tree trip trouble true trust try turn twelve twenty type typical unable under understand union unit university upon use used useful user usual value various very view village visit voice vote wait walk wall want war watch water wave way weak weapon wear weather week weight welcome west western what when whether which while white whole whose wide wife wild will win wind window wine wing winner winter wish within without woman wonder wood word work world worry worth write yard year yellow yes yesterday yet you young your yourself').split(/\s+/);
const mkPrefix = (n) => { const w = []; for (let i = 0; i < n; i++) w.push(WORDS[(i * 7919) % WORDS.length]); return w.join(' '); };
const sys = 'You are a helpful coding agent. ' + mkPrefix(4000);
const reqBody = { model: 'x', messages: [{ role: 'system', content: sys }, { role: 'user', content: 'Reply with exactly one word: ready.' }], max_tokens: 8, temperature: 0, chat_template_kwargs: { enable_thinking: false } };

const T0 = Date.now();
const log = (...a) => console.log(`[${String(Math.round((Date.now() - T0) / 1000)).padStart(4)}s]`, ...a);
const out = { ts: new Date().toISOString(), change: 'LLAMA_PREAD_THREADS=4 (env-only)', phases: {} };
function save() { fs.writeFileSync(`${DIR}/bench/gate-k6a.json`, JSON.stringify(out, null, 1)); }

async function jfetch(url, opts = {}, t = 20000) {
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(t) });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url.slice(0, 80)}: ${text.slice(0, 150)}`);
  return text;
}
async function health() { try { const r = await fetch(`${API}/health`, { signal: AbortSignal.timeout(4000) }); return r.ok; } catch { return false; } }
async function appLog() { return jfetch(`${MGR}/api/text?path=${enc('/data/PS5LM/app.log')}`, {}, 30000); }

async function uploadEnv(content) {
  const size = Buffer.byteLength(content);
  const prepBody = 'path=' + enc('/data/PS5LM') + '&src=' + enc('env.txt') +
    '&total=' + size + '&count=1&rels=' + enc('env.txt') + '&sizes=' + size + '&overwrite=1';
  const prep = JSON.parse(await jfetch(`${MGR}/api/upload/prepare`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: prepBody }));
  if (!prep.task_id) throw new Error('prepare failed');
  await jfetch(`${MGR}/api/upload-file`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', 'X-WFM-Task-ID': prep.task_id, 'X-WFM-Path': enc('/data/PS5LM'), 'X-WFM-Rel': 'env.txt', 'X-WFM-Size': String(size), 'X-WFM-Overwrite': '1' },
    body: content,
  }, 30000);
  await jfetch(`${MGR}/api/upload/finish?task_id=${prep.task_id}`, { method: 'POST' });
}

async function restart() {
  if (await health()) {
    try { await jfetch(`${MGR}/api/text/create?path=${enc('/data/PS5LM')}&name=quit`, { method: 'POST' }); } catch {}
    const end = Date.now() + 90000;
    while (Date.now() < end) { if (!(await health())) break; await sleep(3000); }
    await sleep(3000);
    const list = JSON.parse(await jfetch(`${MGR}/api/list?path=${enc('/data/PS5LM')}`));
    if ((list.entries || []).some((e) => e.name === 'quit')) {
      await jfetch(`${MGR}/api/delete`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'paths=' + enc('/data/PS5LM/quit') });
    }
  }
  const tLaunch = Date.now();
  await jfetch(`${MGR}/api/launch-elf`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'path=' + enc(P_ELF) }, 30000);
  const end = Date.now() + 600000;
  while (Date.now() < end) { if (await health()) break; await sleep(5000); }
  if (!(await health())) throw new Error('no health after launch');
  const bootS = +((Date.now() - tLaunch) / 1000).toFixed(1);
  await sleep(3000);
  return bootS;
}

async function timedStream(label) {
  const w0 = Date.now();
  const res = await fetch(`${API}/v1/chat/completions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...reqBody, stream: true }), signal: AbortSignal.timeout(600000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = ''; let ttftMs = null; let finalTimings = null;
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
      const now = Date.now();
      const delta = j.choices && j.choices[0] && j.choices[0].delta;
      if (ttftMs === null && delta && delta.content) ttftMs = now - w0;
      if (j.timings) finalTimings = j.timings;
    }
  }
  const wall = (Date.now() - w0) / 1000;
  log(`${label}: wall ${wall.toFixed(2)}s ttft ${ttftMs}ms`);
  return { label, wall_s: +wall.toFixed(2), ttft_ms: ttftMs, timings: finalTimings };
}

function runNode(script, args, phaseName) {
  const t = Date.now();
  const r = spawnSync('node', [script, ...args], { cwd: DIR, encoding: 'utf8', timeout: 1500000, maxBuffer: 64 * 1024 * 1024 });
  const dt = ((Date.now() - t) / 1000).toFixed(0);
  const txt = (r.stdout || '') + (r.stderr ? '\n--stderr--\n' + r.stderr : '');
  fs.appendFileSync(`${DIR}/bench/gate-k6a.log`, `\n=== ${phaseName} (${dt}s, status=${r.status}) ===\n${txt}\n`);
  log(`${phaseName}: ${dt}s status=${r.status}`);
  if (r.status !== 0) log(`${phaseName} OUTPUT TAIL:\n` + txt.split('\n').slice(-12).join('\n'));
  return { status: r.status, seconds: +dt, tail: txt.split('\n').slice(-6).join('\n') };
}

const readJson = (p) => { try { return JSON.parse(fs.readFileSync(`${DIR}/bench/${p}`, 'utf8')); } catch { return null; } };

(async () => {
  fs.writeFileSync(`${DIR}/bench/gate-k6a.log`, `k6a gate start ${out.ts}\n`);

  // 0. pre-state + rollback snapshot
  log('--- pre-state ---');
  out.phases.pre = { healthy: await health() };
  const envPre = await jfetch(`${MGR}/api/text?path=${enc('/data/PS5LM/env.txt')}`);
  fs.writeFileSync(`${DIR}/bench/env-k6a-pre-gate.txt`, envPre);
  out.phases.pre.env_before = envPre;
  out.phases.pre.rollback = 'env.txt -> "LLAMA_COMPACT_KPOOL=1\\n\\n" + restart (eboot unchanged: k1 f308a502...)';
  log(`env before: ${JSON.stringify(envPre)}`);

  // 1. stage env (N=4) + restart + verify
  log('--- stage env LLAMA_PREAD_THREADS=4 -> restart ---');
  await uploadEnv('LLAMA_COMPACT_KPOOL=1\nLLAMA_PREAD_THREADS=4\n\n');
  const bootS = await restart();
  const logTxt = await appLog();
  const envLines = logTxt.split('\n').filter((l) => /ps5lm-app: env /.test(l)).slice(-4);
  const envOk = envLines.some((l) => l.includes('LLAMA_PREAD_THREADS=4'));
  out.phases.stage = { boot_to_ready_s: bootS, env_lines: envLines, env_ok: envOk };
  log(`boot ${bootS}s; env: ${JSON.stringify(envLines)} -> ${envOk ? 'OK' : 'MISMATCH'}`);
  if (!envOk) throw new Error('env verification failed');

  // 2. pool free @ready
  const m = logTxt.match(/memory when ready:[^\n]*?pool free ([\d.]+) GiB/);
  const poolFree = m ? +m[1] : null;
  out.phases.pool = { free_gib: poolFree };
  log(`pool free @ready: ${poolFree} GiB`);

  // 3. cold TTFT (primary criterion; first request on this fresh boot)
  log('--- cold TTFT (fixed 4043-tok prompt) ---');
  out.phases.cold_ttft = await timedStream('gate-cold');
  save();

  // 4. battery reg,prefill
  log('--- battery reg,prefill ---');
  out.phases.battery = runNode('battery-159.js', ['k6a', 'reg,prefill'], 'battery');
  const batt = readJson('battery-159-k6a.json');
  out.battery = batt; save();

  // 5. screen fresh
  log('--- screen fresh ---');
  out.phases.screen_fresh = runNode('depth-proper.js', ['k6a', '--screen'], 'screen-fresh');
  out.screen_fresh = readJson('bench-depth-screen-k6a.json'); save();

  // 6. screen warm (immediate second run)
  log('--- screen warm ---');
  out.phases.screen_warm = runNode('depth-proper.js', ['k6a-warm', '--screen'], 'screen-warm');
  out.screen_warm = readJson('bench-depth-screen-k6a-warm.json'); save();

  // 7. verdict
  const fmt = (v, d = 1) => (v == null ? '  --  ' : (+v).toFixed(d));
  let regPass = false, prefill = null, freshCold = null, freshHot = null, warmAvg = null;
  if (batt && batt.reg) {
    const r = batt.reg;
    regPass = (r.c391 === '391' && r.tools === 'get_weather' && /red/i.test(String(r.vision)));
  }
  if (batt && batt.prefill) prefill = batt.prefill.prefill_tok_s;
  if (out.screen_fresh && out.screen_fresh.samples) {
    const c = out.screen_fresh.samples.find((s) => s.sample === 'cold');
    const h = out.screen_fresh.samples.find((s) => s.sample === 'hot');
    freshCold = c ? c.decode_tok_s : null; freshHot = h ? h.decode_tok_s : null;
  }
  if (out.screen_warm && out.screen_warm.avg != null) warmAvg = out.screen_warm.avg;
  const ttft = out.phases.cold_ttft.ttft_ms;

  const checks = {
    reg_pass: regPass,
    prefill_ge_82: prefill != null && prefill >= 82.0,
    fresh_hot_ge_31_5: freshHot != null && freshHot >= 31.5,
    warm_ge_38_5: warmAvg != null && warmAvg >= 38.5,
    no_regress_prefill: prefill != null && prefill >= 81.9,
    no_regress_cold: freshCold != null && freshCold >= 24.3,
    cold_ttft_le_16400: ttft != null && ttft <= 16400,
    pool_free_ge_0_75: poolFree != null && poolFree >= 0.75,
  };
  const verdict = Object.values(checks).every(Boolean) ? 'ADOPT' : 'REJECT';
  out.checks = checks; out.verdict = verdict;
  out.baselines_k1 = { prefill: 82.4, cold: 25.3, hot: 29.8, warm: 38.8, ttft_ms: [17608, 17095, 17359, 17234] };
  out.sweep_n4_ttft_ms = [16034, 15849];

  console.log('\n================ k6a GATE VERDICT ================');
  console.log('metric            k6a(N=4)   k1 base    crit');
  console.log('reg               ' + (regPass ? 'PASS' : 'FAIL') + '        PASS       PASS');
  console.log('prefill tok/s     ' + fmt(prefill) + '        82.4       >=82.0');
  console.log('fresh cold tok/s  ' + fmt(freshCold) + '        25.3       >=24.3');
  console.log('fresh hot tok/s   ' + fmt(freshHot) + '        29.8       >=31.5');
  console.log('warm avg tok/s    ' + fmt(warmAvg) + '        38.8       >=38.5');
  console.log('cold TTFT ms      ' + fmt(ttft, 0) + '        17324avg   <=16400');
  console.log('pool free GiB     ' + fmt(poolFree, 2) + '        0.98       >=0.75');
  console.log('==================================================');
  console.log('criteria:'); for (const [k, v] of Object.entries(checks)) console.log(`  ${v ? 'PASS' : 'FAIL'}  ${k}`);
  console.log(`\nVERDICT: ${verdict}`);

  // 8. apply verdict
  if (verdict === 'REJECT') {
    log('--- REJECT: restore env.txt to k1 + restart ---');
    await uploadEnv('LLAMA_COMPACT_KPOOL=1\n\n');
    await restart();
    out.env_restored_to_k1 = true;
  } else {
    log('--- ADOPT: env.txt keeps LLAMA_PREAD_THREADS=4 (app already running with it) ---');
  }
  save();
  log('saved bench/gate-k6a.json + bench/gate-k6a.log');
})().catch((e) => { console.error('FATAL', e.message); out.fatal = e.message; save(); process.exit(1); });
