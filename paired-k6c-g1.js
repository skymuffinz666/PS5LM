'use strict';
// Paired G1-vs-N4 experiment (pre-registered). Question: is G1's ~200 ms TTFT edge (3 samples
// 15643/15726/15876, all below the N=4-era avg 15942) real, or session drift vs the k6a-era
// N=4 band (15849-16034)? Design: interleaved-ish paired arms in ONE session, n=2 each:
//   arm A = k1 eboot  + env N4            (the current prod shape, V0 fills)
//   arm B = k6c eboot + env N4+SPAN_GAP=1 (the G1 shape)
// Order: A1 A2 B1 B2 (arm swaps between halves; each arm measured cold-first-request x2).
// Pre-registered criterion: ADOPT G1 iff mean(B) < mean(A) - 100 ms. Borderline (0..-100) or
// regression -> keep A (close span-merge). Final state = the winning arm (redeployed if needed).
const fs = require('fs');
const MGR = 'http://192.168.1.44:8888';
const API = 'http://192.168.1.44:8081';
const P_ELF = '/data/PS5LM/launch-PPSA99575.elf';
const DEST_TITLE = '/data/homebrew/PPSA99575';
const DIR = 'D:/AIProjects/PS5LM';
const K1_EBOOT  = `${DIR}/deploy-162/eboot-k1.bin`;
const K6C_EBOOT = `${DIR}/deploy-162/eboot-k6c.bin`;
const ENV_A = 'LLAMA_COMPACT_KPOOL=1\nLLAMA_PREAD_THREADS=4\n\n';
const ENV_B = 'LLAMA_COMPACT_KPOOL=1\nLLAMA_PREAD_THREADS=4\nLLAMA_MOE_SPAN_GAP=1\n\n';

const WORDS = ('ability able about above across act add admit affect afford agree air allow almost alone along already also always among amount animal another answer appear area argue arm around arrive art article ask attention away ball bank base beautiful begin below benefit between billion bit body book born budget build business buy call camera campaign cancer candidate capital car career carry center century certain chair challenge chance change character charge check child choice choose church citizen city claim class clean clear client clock close coach cold collect college color come common community company compare computer concern condition conference confirm consider contain content continue control cool corner cost could count country course cover create credit crime cultural current customer cut damage danger dark data daughter dead deal death decide decision deep defense degree demand democracy describe design desire detail determine develop device die difference difficult dinner direct doctor dog door doubt draw dream drive drop dry during each early earth ease east easy edge education effort egg eight either electric strong street structure student study stuff style subject success sudden suffer summer sun supply support sure surface sweet system table talk tax teacher team technology television tell ten term terrible text than thank theory there thick thin thing think third those though thought thousand threat three through throw thus ticket time tiny tip tired title today together token tomorrow tone tonight too tool top topic total touch tour toward town track trade traditional training travel treat tree trip trouble true trust try turn twelve twenty type typical unable under understand union unit university upon use used useful user usual value various very view village visit voice vote wait walk wall want war watch water wave way weak weapon wear weather week weight welcome west western what when whether which while white whole whose wide wife wild will win wind window wine wing winner winter wish within without woman wonder wood word work world worry worth write yard year yellow yes yesterday yet you young your yourself').split(/\s+/);
const mkPrefix = (n) => { const w = []; for (let i = 0; i < n; i++) w.push(WORDS[(i * 7919) % WORDS.length]); return w.join(' '); };
const sys = 'You are a helpful coding agent. ' + mkPrefix(4000);
const reqBody = { model: 'x', messages: [{ role: 'system', content: sys }, { role: 'user', content: 'Reply with exactly one word: ready.' }], max_tokens: 8, temperature: 0, chat_template_kwargs: { enable_thinking: false } };

const T0 = Date.now();
const log = (...a) => console.log(`[${String(Math.round((Date.now() - T0) / 1000)).padStart(4)}s]`, ...a);
const out = { ts: new Date().toISOString(), change: 'paired G1-vs-N4 experiment', criterion: 'ADOPT G1 iff mean(B) < mean(A) - 100 ms', phases: {} };
const save = () => fs.writeFileSync(`${DIR}/bench/paired-k6c-g1.json`, JSON.stringify(out, null, 1));

async function jfetch(url, opts = {}, t = 20000) {
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(t) });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url.slice(0, 80)}: ${text.slice(0, 150)}`);
  return text;
}
async function health() { try { const r = await fetch(`${API}/health`, { signal: AbortSignal.timeout(4000) }); return r.ok; } catch { return false; } }

async function uploadFile(remotePath, relName, localPath, content) {
  const buf = content != null ? Buffer.from(content) : fs.readFileSync(localPath);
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const enc = encodeURIComponent;

async function arm(eboot, env, tag, verifyFrag) {
  await quitAndWait();
  const upSize = await uploadFile(DEST_TITLE, 'eboot.bin', eboot);
  await uploadFile('/data/PS5LM', 'env.txt', null, env);
  const bootS = await launchAndWait();
  const list = JSON.parse(await jfetch(`${MGR}/api/list?path=${enc(DEST_TITLE)}`));
  const eb = (list.entries || []).find((e) => e.name === 'eboot.bin');
  const localSize = fs.statSync(eboot).size;
  if (!eb || eb.size !== localSize) throw new Error(`${tag}: remote eboot ${eb && eb.size} != local ${localSize}`);
  const appLog = await jfetch(`${MGR}/api/text?path=${enc('/data/PS5LM/app.log')}`, {}, 30000);
  const envLines = appLog.split('\n').filter((l) => /ps5lm-app: env /.test(l)).slice(-5);
  if (!envLines.some((l) => l.includes(verifyFrag))) throw new Error(`${tag}: env verify failed ${JSON.stringify(envLines)}`);
  log(`${tag}: deployed + verified (eboot ${localSize} B, boot ${bootS}s, env ok)`);
  return { eboot_bytes: localSize, boot_to_ready_s: bootS, env_lines: envLines };
}

(async () => {
  fs.writeFileSync(`${DIR}/bench/paired-k6c-g1.log`, `paired experiment start ${out.ts}\n`);
  try {
    // arm A: k1 + N4 (current prod shape)
    log('--- arm A (k1 + N4): deploy, 2 cold TTFT samples ---');
    out.phases.A_deploy = await arm(K1_EBOOT, ENV_A, 'A', 'LLAMA_PREAD_THREADS=4');
    out.phases.A1 = await timedStream('A-cold-1'); save();
    await quitAndWait();
    out.phases.A_reboot_s = await launchAndWait();
    out.phases.A2 = await timedStream('A-cold-2'); save();

    // arm B: k6c + N4 + SPAN_GAP=1 (G1 shape)
    log('--- arm B (k6c + SPAN_GAP=1): deploy, 2 cold TTFT samples ---');
    out.phases.B_deploy = await arm(K6C_EBOOT, ENV_B, 'B', 'LLAMA_MOE_SPAN_GAP=1');
    out.phases.B1 = await timedStream('B-cold-1'); save();
    await quitAndWait();
    out.phases.B_reboot_s = await launchAndWait();
    out.phases.B2 = await timedStream('B-cold-2'); save();

    // verdict
    const a = [out.phases.A1.ttft_ms, out.phases.A2.ttft_ms];
    const b = [out.phases.B1.ttft_ms, out.phases.B2.ttft_ms];
    const mean = (x) => x.reduce((s, v) => s + v, 0) / x.length;
    const mA = mean(a), mB = mean(b);
    out.comparison = { A_samples: a, B_samples: b, A_avg: +mA.toFixed(1), B_avg: +mB.toFixed(1), delta_ms: +(mB - mA).toFixed(1) };
    const adopt = mB < mA - 100;
    out.verdict = adopt ? 'ADOPT G1 (k6c eboot + SPAN_GAP=1)' : 'KEEP k1+N4 (close span-merge)';
    console.log('\n================ PAIRED G1-vs-N4 ================');
    console.log(`arm A (k1+N4):     ${a.join(' / ')} ms  avg ${mA.toFixed(1)}`);
    console.log(`arm B (k6c+G1):    ${b.join(' / ')} ms  avg ${mB.toFixed(1)}`);
    console.log(`delta B-A: ${(mB - mA).toFixed(1)} ms   criterion: adopt iff < -100`);
    console.log(`VERDICT: ${out.verdict}`);

    // final state: ensure the winning arm is deployed
    if (adopt) {
      // arm B was last deployed; verify it is still running, else redeploy
      if (!(await health())) {
        await uploadFile(DEST_TITLE, 'eboot.bin', K6C_EBOOT);
        await uploadFile('/data/PS5LM', 'env.txt', null, ENV_B);
        await launchAndWait();
      }
      log('final state: arm B (G1) running');
    } else {
      log('--- restoring arm A (k1 + N4) ---');
      await quitAndWait();
      await uploadFile(DEST_TITLE, 'eboot.bin', K1_EBOOT);
      await uploadFile('/data/PS5LM', 'env.txt', null, ENV_A);
      await launchAndWait();
      log('final state: arm A (k1+N4) running');
    }
    save();
    log('saved bench/paired-k6c-g1.json');
  } catch (e) {
    out.fatal = e.message;
    console.error('FATAL', e.message);
    save();
    process.exit(1);
  }
})().catch((e) => { console.error('FATAL', e.message); out.fatal = e.message; save(); process.exit(1); });
