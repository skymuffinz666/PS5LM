'use strict';
// k6c gate: span-merge expert reads (LLAMA_MOE_SPAN_GAP=2) on the k1 tree + k6c build.
// Design (bench/k6c-shape-sim.json): gap-tolerant span-merge, staging variant - gapped spans read
// file->staging (chunked, 64 MiB), needed slices memcpy'd to V0-assigned bank slots; single-fill
// (expert+slot contiguous) spans keep the direct-to-bank read; slot/LRU semantics untouched.
// Sim projection: G2 = calls -34% / bytes x1.34 overall; whale-sweep -64% calls. Expected gain
// ~0.8-1.6 s on top of N=4 (partially overlapping mechanism), bounded 0-3.7 s.
//
// CONFIG.DECISION is filled after ctrl-k1seq.js attributes the k6a gate's hot/warm "fails":
//   case A (sequence artifact): N=4 adopted as override -> env stacks PREAD_THREADS=4 + SPAN_GAP=2,
//          baseline = N=4 band (TTFT 15849/15858/16034), TTFT criterion must beat the N=4 band.
//   case B (real k6a regression): k6a REJECT stands -> env = k1 + SPAN_GAP=2 only,
//          baseline = k1 band (17095-17608), TTFT criterion <= 16400 (k6a-gate pattern).
// Sequence is IDENTICAL to gate-k6a.js (cold TTFT first -> battery -> screen fresh -> screen warm)
// so results are sequence-matched against both the k6a gate and the ctrl-k1seq control.
const fs = require('fs');
const { spawnSync } = require('child_process');
const MGR = 'http://192.168.1.44:8888';
const API = 'http://192.168.1.44:8081';
const P_ELF = '/data/PS5LM/launch-PPSA99575.elf';
const DEST_TITLE = '/data/homebrew/PPSA99575';
const DIR = 'D:/AIProjects/PS5LM';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const enc = encodeURIComponent;

// --- fill in after ctrl-k1seq: 'A' (N=4 override adopted, stack) or 'B' (k6a reject stands) ---
const DECISION = process.env.K6C_DECISION || 'B';
// the build tree lives on the WSL side; D: is a separate mirror without build output
const WSL_BUILD = '\\\\wsl.localhost\\Ubuntu\\home\\skylar\\PS5LM\\build\\app-ps5\\title\\PPSA99575';
const CONFIG = DECISION === 'A'
  ? {
      env: 'LLAMA_COMPACT_KPOOL=1\nLLAMA_PREAD_THREADS=4\nLLAMA_MOE_SPAN_GAP=2\n\n',
      k6c_eboot: `${WSL_BUILD}/eboot.bin`,
      baseline_name: 'N=4 (k6a gate + sweep)',
      baseline: { prefill: 89.7, cold: 26.8, hot: 31.4, warm: 35.5, ttft_ms: 15942 },
      ttft_crit: 15700,          // below the N=4 best sample (15849) with margin
      ttft_crit_label: '<=15700 (below N=4 best 15849)',
      hot_crit: 31.0, warm_crit: 35.0,   // sequence-matched vs the N=4 gate run (artifacts included)
      rollback_eboot: `${DIR}/deploy-162/eboot-k1.bin`,  // k1 f308a502 (N=4 is env-only on k1)
      rollback_env: 'LLAMA_COMPACT_KPOOL=1\nLLAMA_PREAD_THREADS=4\n\n',
      rollback_note: 'k1 eboot f308a502... + env COMPACT_KPOOL+PREAD_THREADS=4 (the N=4 adopted shape)',
    }
  : {
      env: 'LLAMA_COMPACT_KPOOL=1\nLLAMA_MOE_SPAN_GAP=2\n\n',
      k6c_eboot: `${WSL_BUILD}/eboot.bin`,
      baseline_name: 'k1 (N=8)',
      baseline: { prefill: 82.4, cold: 25.3, hot: 29.8, warm: 38.8, ttft_ms: 17324 },
      ttft_crit: 16400,          // k6a-gate pattern: >= 0.9 s better than the 17324 ms avg
      ttft_crit_label: '<=16400 (k6a-gate pattern)',
      hot_crit: 31.5, warm_crit: 38.5,
      rollback_eboot: `${DIR}/deploy-162/eboot-k1.bin`,
      rollback_env: 'LLAMA_COMPACT_KPOOL=1\n\n',
      rollback_note: 'k1 eboot f308a502... + env COMPACT_KPOOL=1 (pinned prod)',
    };

// --- fixed prompt: IDENTICAL construction to gate-k6a.js / k6a-sweep.js ---
const WORDS = ('ability able about above across act add admit affect afford agree air allow almost alone along already also always among amount animal another answer appear area argue arm around arrive art article ask attention away ball bank base beautiful begin below benefit between billion bit body book born budget build business buy call camera campaign cancer candidate capital car career carry center century certain chair challenge chance change character charge check child choice choose church citizen city claim class clean clear client clock close coach cold collect college color come common community company compare computer concern condition conference confirm consider contain content continue control cool corner cost could count country course cover create credit crime cultural current customer cut damage danger dark data daughter dead deal death decide decision deep defense degree demand democracy describe design desire detail determine develop device die difference difficult dinner direct doctor dog door doubt draw dream drive drop dry during each early earth ease east easy edge education effort egg eight either electric strong street structure student study stuff style subject success sudden suffer summer sun supply support sure surface sweet system table talk tax teacher team technology television tell ten term terrible text than thank theory there thick thin thing think third those though thought thousand threat three through throw thus ticket time tiny tip tired title today together token tomorrow tone tonight too tool top topic total touch tour toward town track trade traditional training travel treat tree trip trouble true trust try turn twelve twenty type typical unable under understand union unit university upon use used useful user usual value various very view village visit voice vote wait walk wall want war watch water wave way weak weapon wear weather week weight welcome west western what when whether which while white whole whose wide wife wild will win wind window wine wing winner winter wish within without woman wonder wood word work world worry worth write yard year yellow yes yesterday yet you young your yourself').split(/\s+/);
const mkPrefix = (n) => { const w = []; for (let i = 0; i < n; i++) w.push(WORDS[(i * 7919) % WORDS.length]); return w.join(' '); };
const sys = 'You are a helpful coding agent. ' + mkPrefix(4000);
const reqBody = { model: 'x', messages: [{ role: 'system', content: sys }, { role: 'user', content: 'Reply with exactly one word: ready.' }], max_tokens: 8, temperature: 0, chat_template_kwargs: { enable_thinking: false } };

const T0 = Date.now();
const log = (...a) => console.log(`[${String(Math.round((Date.now() - T0) / 1000)).padStart(4)}s]`, ...a);
const out = { ts: new Date().toISOString(), change: `k6c span-merge LLAMA_MOE_SPAN_GAP=2 (decision ${DECISION})`, config: CONFIG, phases: {} };
function save() { fs.writeFileSync(`${DIR}/bench/gate-k6c.json`, JSON.stringify(out, null, 1)); }

async function jfetch(url, opts = {}, t = 20000) {
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(t) });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url.slice(0, 80)}: ${text.slice(0, 150)}`);
  return text;
}
async function health() { try { const r = await fetch(`${API}/health`, { signal: AbortSignal.timeout(4000) }); return r.ok; } catch { return false; } }
async function appLog() { return jfetch(`${MGR}/api/text?path=${enc('/data/PS5LM/app.log')}`, {}, 30000); }

async function uploadFile(remotePath, relName, localPath) {
  const buf = fs.readFileSync(localPath);
  const size = buf.length;
  const prepBody = 'path=' + enc(remotePath) + '&src=' + enc(relName) +
    '&total=' + size + '&count=1&rels=' + enc(relName) + '&sizes=' + size + '&overwrite=1';
  const prep = JSON.parse(await jfetch(`${MGR}/api/upload/prepare`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: prepBody }));
  if (!prep.task_id) throw new Error('prepare failed');
  await jfetch(`${MGR}/api/upload-file`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', 'X-WFM-Task-ID': prep.task_id, 'X-WFM-Path': enc(remotePath), 'X-WFM-Rel': relName, 'X-WFM-Size': String(size), 'X-WFM-Overwrite': '1' },
    body: buf,
  }, 900000);
  await jfetch(`${MGR}/api/upload/finish?task_id=${prep.task_id}`, { method: 'POST' });
  return size;
}
async function uploadEnv(content) {
  const size = Buffer.byteLength(content);
  const prepBody = 'path=' + enc('/data/PS5LM') + '&src=' + enc('env.txt') +
    '&total=' + size + '&count=1&rels=' + enc('env.txt') + '&sizes=' + size + '&overwrite=1';
  const prep = JSON.parse(await jfetch(`${MGR}/api/upload/prepare`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: prepBody }));
  if (!prep.task_id) throw new Error('env prepare failed');
  await jfetch(`${MGR}/api/upload-file`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', 'X-WFM-Task-ID': prep.task_id, 'X-WFM-Path': enc('/data/PS5LM'), 'X-WFM-Rel': 'env.txt', 'X-WFM-Size': String(size), 'X-WFM-Overwrite': '1' },
    body: content,
  }, 30000);
  await jfetch(`${MGR}/api/upload/finish?task_id=${prep.task_id}`, { method: 'POST' });
}

async function quitAndWait() {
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
}

async function launchAndWait() {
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
  fs.appendFileSync(`${DIR}/bench/gate-k6c.log`, `\n=== ${phaseName} (${dt}s, status=${r.status}) ===\n${txt}\n`);
  log(`${phaseName}: ${dt}s status=${r.status}`);
  if (r.status !== 0) log(`${phaseName} OUTPUT TAIL:\n` + txt.split('\n').slice(-12).join('\n'));
  return { status: r.status, seconds: +dt, tail: txt.split('\n').slice(-6).join('\n') };
}

const readJson = (p) => { try { return JSON.parse(fs.readFileSync(`${DIR}/bench/${p}`, 'utf8')); } catch { return null; } };
const sha256 = (p) => require('crypto').createHash('sha256').update(fs.readFileSync(p)).digest('hex');

(async () => {
  fs.writeFileSync(`${DIR}/bench/gate-k6c.log`, `k6c gate start ${out.ts} (decision ${DECISION})\n`);

  // 0. pre-state + artifact verification
  log('--- pre-state ---');
  out.phases.pre = { healthy: await health() };
  const envPre = await jfetch(`${MGR}/api/text?path=${enc('/data/PS5LM/env.txt')}`);
  fs.writeFileSync(`${DIR}/bench/env-k6c-pre-gate.txt`, envPre);
  out.phases.pre.env_before = envPre;
  const k6cSha = sha256(CONFIG.k6c_eboot);
  const k6cSize = fs.statSync(CONFIG.k6c_eboot).size;
  const rbSha = sha256(CONFIG.rollback_eboot);
  out.phases.pre.artifacts = { k6c_eboot: CONFIG.k6c_eboot, k6c_sha256: k6cSha, k6c_size: k6cSize, rollback_eboot: CONFIG.rollback_eboot, rollback_sha256: rbSha };
  log(`k6c eboot ${k6cSha.slice(0, 8)}... (${k6cSize} B); rollback ${rbSha.slice(0, 8)}...`);
  out.phases.pre.rollback = CONFIG.rollback_note;

  // 1. deploy: quit -> upload k6c eboot -> stage env -> launch
  log('--- deploy: quit -> upload k6c eboot + env -> launch ---');
  await quitAndWait();
  const upSize = await uploadFile(DEST_TITLE, 'eboot.bin', CONFIG.k6c_eboot);
  if (upSize !== k6cSize) throw new Error(`uploaded size ${upSize} != ${k6cSize}`);
  await uploadEnv(CONFIG.env);
  const bootS = await launchAndWait();
  out.phases.stage = { boot_to_ready_s: bootS, eboot_uploaded_bytes: upSize };

  // 2. verify: remote eboot size, env lines, build line
  const list = JSON.parse(await jfetch(`${MGR}/api/list?path=${enc(DEST_TITLE)}`));
  const eb = (list.entries || []).find((e) => e.name === 'eboot.bin');
  const remoteSize = eb ? eb.size : null;
  const logTxt = await appLog();
  const envLines = logTxt.split('\n').filter((l) => /ps5lm-app: env /.test(l)).slice(-4);
  const buildLines = logTxt.split('\n').filter((l) => /build|stamp/i.test(l)).slice(-4);
  const envOk = envLines.some((l) => l.includes('LLAMA_MOE_SPAN_GAP=2'));
  const ebootOk = remoteSize === k6cSize;
  out.phases.stage.remote_eboot_size = remoteSize;
  out.phases.stage.env_lines = envLines;
  out.phases.stage.build_lines = buildLines;
  out.phases.stage.env_ok = envOk;
  out.phases.stage.eboot_ok = ebootOk;
  log(`boot ${bootS}s; remote eboot ${remoteSize} B (${ebootOk ? 'OK' : 'MISMATCH'}); env ${JSON.stringify(envLines)} -> ${envOk ? 'OK' : 'MISMATCH'}`);
  log(`build lines: ${JSON.stringify(buildLines)}`);
  if (!envOk || !ebootOk) throw new Error('deploy verification failed');

  // 3-7. measurements (new binary: a crash anywhere here still restores k1 at the end)
  let poolFree = null;
  try {
    // 3. pool free @ready
    const m = logTxt.match(/memory when ready:[^\n]*?pool free ([\d.]+) GiB/);
    poolFree = m ? +m[1] : null;
    out.phases.pool = { free_gib: poolFree };
    log(`pool free @ready: ${poolFree} GiB`);

    // 4. cold TTFT (primary criterion; first request on this fresh boot; sequence = gate-k6a)
    log('--- cold TTFT (fixed 4043-tok prompt) ---');
    out.phases.cold_ttft = await timedStream('gate-cold');
    save();

    // 5. battery reg,prefill
    log('--- battery reg,prefill ---');
    out.phases.battery = runNode('battery-159.js', ['k6c', 'reg,prefill'], 'battery');
    out.battery = readJson('battery-159-k6c.json'); save();

    // 6. screen fresh
    log('--- screen fresh ---');
    out.phases.screen_fresh = runNode('depth-proper.js', ['k6c', '--screen'], 'screen-fresh');
    out.screen_fresh = readJson('bench-depth-screen-k6c.json'); save();

    // 7. screen warm (immediate second run)
    log('--- screen warm ---');
    out.phases.screen_warm = runNode('depth-proper.js', ['k6c-warm', '--screen'], 'screen-warm');
    out.screen_warm = readJson('bench-depth-screen-k6c-warm.json'); save();
  } catch (measErr) {
    out.measure_error = measErr.message;
    log(`MEASUREMENT FAILURE: ${measErr.message} -> restoring k1`);
    save();
    await quitAndWait().catch(() => {});
    await uploadFile(DEST_TITLE, 'eboot.bin', CONFIG.rollback_eboot).catch((e) => log(`rollback eboot upload failed: ${e.message}`));
    await uploadEnv(CONFIG.rollback_env).catch((e) => log(`rollback env upload failed: ${e.message}`));
    await launchAndWait().catch((e) => log(`rollback launch failed: ${e.message}`));
    out.restored = CONFIG.rollback_note + ' (after measurement failure)';
    save();
    log('saved bench/gate-k6c.json + bench/gate-k6c.log (crash path)');
    return;
  }

  // 8. verdict
  const fmt = (v, d = 1) => (v == null ? '  --  ' : (+v).toFixed(d));
  let regPass = false, prefill = null, freshCold = null, freshHot = null, warmAvg = null;
  if (out.battery && out.battery.reg) {
    const r = out.battery.reg;
    regPass = (r.c391 === '391' && r.tools === 'get_weather' && /red/i.test(String(r.vision)));
  }
  if (out.battery && out.battery.prefill) prefill = out.battery.prefill.prefill_tok_s;
  if (out.screen_fresh && out.screen_fresh.samples) {
    const c = out.screen_fresh.samples.find((s) => s.sample === 'cold');
    const h = out.screen_fresh.samples.find((s) => s.sample === 'hot');
    freshCold = c ? c.decode_tok_s : null; freshHot = h ? h.decode_tok_s : null;
  }
  if (out.screen_warm && out.screen_warm.avg != null) warmAvg = out.screen_warm.avg;
  const ttft = out.phases.cold_ttft.ttft_ms;
  const B = CONFIG.baseline;

  const checks = {
    reg_pass: regPass,
    prefill_ge_82: prefill != null && prefill >= 82.0,
    fresh_hot_crit: freshHot != null && freshHot >= CONFIG.hot_crit,
    warm_crit: warmAvg != null && warmAvg >= CONFIG.warm_crit,
    no_regress_prefill: prefill != null && prefill >= 81.9,
    no_regress_cold: freshCold != null && freshCold >= 24.3,
    cold_ttft_crit: ttft != null && ttft <= CONFIG.ttft_crit,
    pool_free_ge_0_75: poolFree != null && poolFree >= 0.75,
  };
  const verdict = Object.values(checks).every(Boolean) ? 'ADOPT' : 'REJECT';
  out.checks = checks; out.verdict = verdict;

  console.log(`\n================ k6c GATE VERDICT (decision ${DECISION}, baseline ${CONFIG.baseline_name}) ================`);
  console.log('metric            k6c(G2)    baseline   crit');
  console.log('reg               ' + (regPass ? 'PASS' : 'FAIL') + '        PASS');
  console.log('prefill tok/s     ' + fmt(prefill) + '        ' + fmt(B.prefill) + '        >=82.0');
  console.log('fresh cold tok/s  ' + fmt(freshCold) + '        ' + fmt(B.cold) + '        >=24.3');
  console.log('fresh hot tok/s   ' + fmt(freshHot) + '        ' + fmt(B.hot) + '        >=' + CONFIG.hot_crit);
  console.log('warm avg tok/s    ' + fmt(warmAvg) + '        ' + fmt(B.warm) + '        >=' + CONFIG.warm_crit);
  console.log('cold TTFT ms      ' + fmt(ttft, 0) + '        ' + fmt(B.ttft_ms, 0) + '        ' + CONFIG.ttft_crit_label);
  console.log('pool free GiB     ' + fmt(poolFree, 2) + '        0.98-0.99    >=0.75');
  console.log('========================================================================');
  console.log('criteria:'); for (const [k, v] of Object.entries(checks)) console.log(`  ${v ? 'PASS' : 'FAIL'}  ${k}`);
  console.log(`\nVERDICT: ${verdict}`);

  // 9. apply verdict
  if (verdict === 'REJECT') {
    log('--- REJECT: restore k1 eboot + env + restart ---');
    await quitAndWait();
    await uploadFile(DEST_TITLE, 'eboot.bin', CONFIG.rollback_eboot);
    await uploadEnv(CONFIG.rollback_env);
    await launchAndWait();
    out.restored = CONFIG.rollback_note;
  } else {
    log(`--- ADOPT: k6c eboot ${k6cSha.slice(0, 8)}... + env kept (app already running with it) ---`);
  }
  save();
  log('saved bench/gate-k6c.json + bench/gate-k6c.log');
})().catch((e) => { console.error('FATAL', e.message); out.fatal = e.message; save(); process.exit(1); });
