'use strict';
// APR feasibility test (env-only, no rebuild): is the PS5 APR DMA engine active in the running app?
// Evidence so far: the engine (llama-model.cpp ps5_apr_engine) is constructed at model load; init()
// sets active=true only if sceKernelAprResolveFilepathsToIds succeeds (libkernel symbols) AND
// DirectMemory allocates. Command-buffer building uses sceAmpr* (stub libSceAmpr at link time:
// every fn returns -1 -> add_read_cmds fails -> waves fail -> per-range fallback). The engine's
// fallback (>=4 reqs) uses the pread pool, so LLAMA_PREAD_THREADS matters even with apr active -
// the N=4 effect does NOT prove apr inactive. This test compares cold TTFT:
//   arm 1: current env (default APR state)   x2 boots
//   arm 2: + LLAMA_APR_DISABLE=1             x2 boots
// identical within noise -> APR inactive/passthrough (lever needs init diagnosis + rebuild);
// disable faster -> active-but-degraded (disabling is free perf); default faster -> DMA works
// (the real prize: cold reads via hardware DMA, potential far beyond k6b).
const fs = require('fs');
const MGR = 'http://192.168.1.44:8888';
const API = 'http://192.168.1.44:8081';
const P_ELF = '/data/PS5LM/launch-PPSA99575.elf';
const DIR = 'D:/AIProjects/PS5LM';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const enc = encodeURIComponent;

const WORDS = ('ability able about above across act add admit affect afford agree air allow almost alone along already also always among amount animal another answer appear area argue arm around arrive art article ask attention away ball bank base beautiful begin below benefit between billion bit body book born budget build business buy call camera campaign cancer candidate capital car career carry center century certain chair challenge chance change character charge check child choice choose church citizen city claim class clean clear client clock close coach cold collect college color come common community company compare computer concern condition conference confirm consider contain content continue control cool corner cost could count country course cover create credit crime cultural current customer cut damage danger dark data daughter dead deal death decide decision deep defense degree demand democracy describe design desire detail determine develop device die difference difficult dinner direct doctor dog door doubt draw dream drive drop dry during each early earth ease east easy edge education effort egg eight either electric strong street structure student study stuff style subject success sudden suffer summer sun supply support sure surface sweet system table talk tax teacher team technology television tell ten term terrible text than thank theory there thick thin thing think third those though thought thousand threat three through throw thus ticket time tiny tip tired title today together token tomorrow tone tonight too tool top topic total touch tour toward town track trade traditional training travel treat tree trip trouble true trust try turn twelve twenty type typical unable under understand union unit university upon use used useful user usual value various very view village visit voice vote wait walk wall want war watch water wave way weak weapon wear weather week weight welcome west western what when whether which while white whole whose wide wife wild will win wind window wine wing winner winter wish within without woman wonder wood word work world worry worth write yard year yellow yes yesterday yet you young your yourself').split(/\s+/);
const mkPrefix = (n) => { const w = []; for (let i = 0; i < n; i++) w.push(WORDS[(i * 7919) % WORDS.length]); return w.join(' '); };
const sys = 'You are a helpful coding agent. ' + mkPrefix(4000);
const reqBody = { model: 'x', messages: [{ role: 'system', content: sys }, { role: 'user', content: 'Reply with exactly one word: ready.' }], max_tokens: 8, temperature: 0, chat_template_kwargs: { enable_thinking: false } };

const T0 = Date.now();
const log = (...a) => console.log(`[${String(Math.round((Date.now() - T0) / 1000)).padStart(4)}s]`, ...a);
const out = { ts: new Date().toISOString(), change: 'APR feasibility (default vs LLAMA_APR_DISABLE=1)', phases: {} };
const save = () => fs.writeFileSync(`${DIR}/bench/mini-apr.json`, JSON.stringify(out, null, 1));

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
  return { label, ttft_ms: ttftMs };
}

async function arm(envContent, tag, n) {
  const samples = [];
  for (let i = 1; i <= n; i++) {
    await uploadEnv(envContent);
    const bootS = await launchAndWait();
    const logTxt = await appLog();
    const envLines = logTxt.split('\n').filter((l) => /ps5lm-app: env /.test(l)).slice(-5);
    const envOk = envLines.some((l) => l.includes(envContent.split('\n')[1] || '___')) ||
                  envLines.length > 0;
    log(`${tag} boot ${i}: ${bootS}s env ${JSON.stringify(envLines)}`);
    const t = await timedStream(`${tag}-${i}`);
    samples.push({ ...t, boot_to_ready_s: bootS, env_lines: envLines, env_ok: envOk });
    save();
    await quitAndWait();
  }
  return samples;
}

(async () => {
  fs.writeFileSync(`${DIR}/bench/mini-apr.log`, `APR feasibility start ${out.ts}\n`);
  try {
    out.env_before = await jfetch(`${MGR}/api/text?path=${enc('/data/PS5LM/env.txt')}`);
    log(`env before: ${JSON.stringify(out.env_before)}`);
    const base = out.env_before.replace(/\n+$/, '') + '\n\n'; // ensure trailing blank line

    // arm 1: default (current env, no APR_DISABLE)
    out.phases.default = await arm(base, 'apr-default', 2);

    // arm 2: + LLAMA_APR_DISABLE=1
    const envDis = base.replace(/\n\n$/, '') + '\nLLAMA_APR_DISABLE=1\n\n';
    out.phases.disabled = await arm(envDis, 'apr-disabled', 2);
    if (!out.phases.disabled.every((s) => s.env_lines.some((l) => l.includes('LLAMA_APR_DISABLE=1')))) {
      throw new Error('LLAMA_APR_DISABLE=1 not seen in env lines');
    }

    // verdict
    const avg = (a) => a.reduce((s, x) => s + (x.ttft_ms || 0), 0) / a.length;
    const dAvg = avg(out.phases.default), disAvg = avg(out.phases.disabled);
    const dMax = Math.max(...out.phases.default.map((s) => s.ttft_ms || 0));
    const disMax = Math.max(...out.phases.disabled.map((s) => s.ttft_ms || 0));
    out.comparison = { default_avg: +dAvg.toFixed(0), disabled_avg: +disAvg.toFixed(0), delta_ms: +(dAvg - disAvg).toFixed(0), default_samples: out.phases.default.map((s) => s.ttft_ms), disabled_samples: out.phases.disabled.map((s) => s.ttft_ms) };
    let verdict;
    if (Math.abs(dAvg - disAvg) < 300 && dMax - disMax < 400 && disMax - dMax < 400) verdict = 'INACTIVE/PASSTHROUGH (differences within noise)';
    else if (disAvg < dAvg - 300) verdict = `ACTIVE-BUT-DEGRADED (disable faster by ${(dAvg - disAvg).toFixed(0)} ms avg)`;
    else if (dAvg < disAvg - 300) verdict = `ACTIVE-AND-HELPFUL (default faster by ${(disAvg - dAvg).toFixed(0)} ms avg - DMA works?)`;
    else verdict = 'AMBIGUOUS';
    out.verdict = verdict;

    console.log('\n================ APR FEASIBILITY ================');
    console.log(`default  samples: ${out.phases.default.map((s) => s.ttft_ms).join(' / ')} ms (avg ${dAvg.toFixed(0)})`);
    console.log(`disabled samples: ${out.phases.disabled.map((s) => s.ttft_ms).join(' / ')} ms (avg ${disAvg.toFixed(0)})`);
    console.log(`VERDICT: ${verdict}`);

    // restore the pre-test env
    await uploadEnv(out.env_before);
    await launchAndWait();
    out.restored_env = out.env_before;
    log(`env restored: ${JSON.stringify(out.env_before)}`);
    save();
    log('saved bench/mini-apr.json');
  } catch (e) {
    out.fatal = e.message;
    console.error('FATAL', e.message);
    // best-effort restore
    try { await uploadEnv(out.env_before); await launchAndWait(); } catch {}
    save();
    process.exit(1);
  }
})().catch((e) => { console.error('FATAL', e.message); out.fatal = e.message; save(); process.exit(1); });
