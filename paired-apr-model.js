'use strict';
// Paired G1-vs-APR confirmation (pre-registered). Question: is the gate's cold-TTFT
// edge (APR candidate 9843 ms vs G1 full-gate baseline 15685 ms) real, or session
// drift? Design: interleaved-ish paired arms in ONE session, n=2 each, cold TTFT
// measured after each reboot:
//   arm A = G1 production (PPSA99575 via launch-PPSA99575.elf, /data model path)
//   arm B = APR candidate (PPSA99580 via apr-caa3138ab1271e18.elf, /app0 model path)
// Order: A1 A2 B1 B2 (arm swaps between halves; each arm measured cold x2).
// Pre-registered criterion: CONFIRM APR iff mean(B) < mean(A) - 100 ms.
// Otherwise the gate edge is not confirmed and G1 stands. Final state = G1 in
// both cases; production adoption of the candidate is a separate decision.
const fs = require('fs');
const MGR = 'http://192.168.1.44:8888';
const API = 'http://192.168.1.44:8081';
const DIR = 'D:/AIProjects/PS5LM';
const G1_ELF = '/data/PS5LM/launch-PPSA99575.elf';
const CAND_ELF = '/data/PS5LM/apr-caa3138ab1271e18.elf';
const G1_MODEL = '/data/PS5LM/models/Qwen4-35B-A3B-UD-IQ2_XXS-00001-of-00002.gguf';
const CAND_MODEL = '/app0/models/Qwen4-35B-A3B-UD-IQ2_XXS-00001-of-00002.gguf';
const T0 = Date.now();
const log = (...a) => console.log(`[${String(Math.round((Date.now() - T0) / 1000)).padStart(4)}s]`, ...a);
const out = { ts: new Date().toISOString(), change: 'paired G1-vs-APR confirmation',
  criterion: 'CONFIRM APR iff mean(B) < mean(A) - 100 ms', phases: {} };
const save = () => fs.writeFileSync(`${DIR}/bench/paired-apr-model.json`, JSON.stringify(out, null, 1));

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
const apiGet = (p) => jfetch(`${API}${p}`);
async function health() { try { return (await fetch(`${API}/health`, { signal: AbortSignal.timeout(4000) })).ok; } catch { return false; } }
async function modelId() { return (JSON.parse(await apiGet('/v1/models'))).data[0].id; }
async function idle() {
  const slots = JSON.parse(await apiGet('/slots'));
  const metrics = await apiGet('/metrics');
  const m = (k) => { const l = metrics.split('\n').find(x => x.startsWith(`llamacpp:${k} `)); return l && l.split(' ')[1]; };
  return slots.length === 1 && slots[0].is_processing === false &&
    m('requests_processing') === '0' && m('requests_deferred') === '0';
}
async function quietWindow() {
  const end = Date.now() + 300000;
  let since;
  for (;;) {
    if (await idle()) {
      since ??= Date.now();
      if (Date.now() - since >= 20000) return;
    } else since = undefined;
    if (Date.now() >= end) throw new Error('Production busy; no idle window');
    await sleep(3000);
  }
}
async function createSignal(name) { await jfetch(`${MGR}/api/text/create?path=${enc('/data/PS5LM')}&name=${name}`, { method: 'POST' }); }
async function removeSignal(name) {
  try { await jfetch(`${MGR}/api/delete`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `paths=${enc('/data/PS5LM/' + name)}` }); } catch (e) { if (!/not found/i.test(e.message)) throw e; }
}
async function quitAndWait(signal) {
  if (!await health()) { await removeSignal(signal); return; }
  await createSignal(signal);
  const end = Date.now() + 120000;
  while (Date.now() < end) { if (!await health()) break; await sleep(3000); }
  if (await health()) throw new Error(`Title did not exit via ${signal}`);
  await sleep(3000);
  await removeSignal(signal);
}
async function sandboxOf(id) {
  const v = JSON.parse(await jfetch(`${MGR}/api/list?path=${enc('/mnt/sandbox')}`));
  return (v.entries || []).some((e) => e.name.startsWith(id + '_'));
}
async function launchAndWait(elf, expectedModel, tag) {
  const t = Date.now();
  await jfetch(`${MGR}/api/launch-elf`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `path=${enc(elf)}` }, 30000);
  const end = Date.now() + 300000;
  while (Date.now() < end) { if (await health()) break; await sleep(5000); }
  if (!await health()) throw new Error(`${tag}: no health after launch`);
  const model = await modelId();
  if (model !== expectedModel) throw new Error(`${tag}: wrong model ${model}`);
  await sleep(3000);
  return +((Date.now() - t) / 1000).toFixed(1);
}
async function timedStream(label) {
  const w0 = Date.now();
  const res = await fetch(`${API}/v1/chat/completions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...reqBody, stream: true }), signal: AbortSignal.timeout(90000),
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
  return { label, ttft_ms: ttftMs };
}

(async () => {
  fs.writeFileSync(`${DIR}/bench/paired-apr-model.log`, `paired APR confirmation start ${out.ts}\n`);
  try {
    // Start state: G1 healthy with the right model; candidate not running.
    if (!await health()) throw new Error('Start: G1 not healthy');
    if (await modelId() !== G1_MODEL) throw new Error(`Start: wrong model ${await modelId()}`);
    if (await sandboxOf('PPSA99580')) throw new Error('Start: candidate sandbox present');
    await quietWindow();
    log('idle; starting arm A (G1)');

    // arm A sample 1 on the currently running G1
    out.phases.A1 = await timedStream('A1 (G1, running)'); save();

    // arm A sample 2 after a fresh G1 reboot
    await quitAndWait('quit');
    out.phases.A_reboot_s = await launchAndWait(G1_ELF, G1_MODEL, 'A2');
    out.phases.A2 = await timedStream('A2 (G1, rebooted)'); save();

    // arm B: candidate, both samples with reboots between
    await quitAndWait('quit');
    out.phases.B_reboot1_s = await launchAndWait(CAND_ELF, CAND_MODEL, 'B1');
    out.phases.B1 = await timedStream('B1 (APR, fresh boot)'); save();
    await quitAndWait('apr-quit');
    out.phases.B_reboot2_s = await launchAndWait(CAND_ELF, CAND_MODEL, 'B2');
    out.phases.B2 = await timedStream('B2 (APR, rebooted)'); save();

    // verdict + restore G1 regardless of outcome
    const a = [out.phases.A1.ttft_ms, out.phases.A2.ttft_ms];
    const b = [out.phases.B1.ttft_ms, out.phases.B2.ttft_ms];
    const mean = (x) => x.reduce((s, v) => s + v, 0) / x.length;
    const mA = mean(a), mB = mean(b);
    out.comparison = { A_samples: a, B_samples: b, A_avg: +mA.toFixed(1), B_avg: +mB.toFixed(1), delta_ms: +(mB - mA).toFixed(1) };
    out.verdict = mB < mA - 100 ? 'CONFIRM: APR candidate faster under paired conditions'
      : 'NOT CONFIRMED: gate edge not reproducible; G1 stands';
    log(out.verdict);
    await quitAndWait('apr-quit');
    out.final_g1_boot_s = await launchAndWait(G1_ELF, G1_MODEL, 'final-G1');
    out.final_state = 'G1';
    console.log('\n================ PAIRED G1-vs-APR ================');
    console.log(`arm A (G1):        ${a.join(' / ')} ms  avg ${mA.toFixed(1)}`);
    console.log(`arm B (APR):       ${b.join(' / ')} ms  avg ${mB.toFixed(1)}`);
    console.log(`delta B-A: ${(mB - mA).toFixed(1)} ms   criterion: confirm iff < -100`);
    console.log(`VERDICT: ${out.verdict}`);
    log(`final state: G1 running (boot ${out.final_g1_boot_s}s)`);
    save();
    log('saved bench/paired-apr-model.json');
  } catch (e) {
    out.fatal = e.message;
    console.error('FATAL', e.message);
    // Best-effort: leave the console on G1.
    try {
      if (await sandboxOf('PPSA99580')) { await quitAndWait('apr-quit'); await launchAndWait(G1_ELF, G1_MODEL, 'fatal-recovery'); }
      else if (!await health()) await launchAndWait(G1_ELF, G1_MODEL, 'fatal-recovery');
      out.final_state = 'G1 (recovery)';
    } catch (e2) { out.final_state = `RECOVERY FAILED: ${e2.message}`; }
    save();
    process.exit(1);
  }
})().catch((e) => { console.error('FATAL', e.message); out.fatal = e.message; save(); process.exit(1); });
