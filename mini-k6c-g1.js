'use strict';
// G1 mini-gate: close span-merge definitively with the mildest variant (LLAMA_MOE_SPAN_GAP=1,
// env-only on the already-built k6c eboot 5cd87cfd...). G2 lost by +2056 ms vs the N=4 band
// (15849-16034); the bench-read re-probe refuted the large-read penalty, so the staging memcpy is
// the prime suspect. G1 halves the staged bytes (sim: calls -22%, bytes x1.15 vs G2's -34%/x1.34).
// Protocol: deploy k6c eboot + env(N=4 + SPAN_GAP=1) -> boot -> verify -> pool -> TTFT#1 ->
// quit/relaunch (no redeploy) -> TTFT#2 -> verdict. Both samples <= 15700 ms -> KEEP (full gate
// follows); otherwise restore k1 eboot + N=4 env (the adopted prod shape).
const fs = require('fs');
const MGR = 'http://192.168.1.44:8888';
const API = 'http://192.168.1.44:8081';
const P_ELF = '/data/PS5LM/launch-PPSA99575.elf';
const DEST_TITLE = '/data/homebrew/PPSA99575';
const DIR = 'D:/AIProjects/PS5LM';
const WSL_BUILD = '\\\\wsl.localhost\\Ubuntu\\home\\skylar\\PS5LM\\build\\app-ps5\\title\\PPSA99575';
const K6C_EBOOT = `${WSL_BUILD}/eboot.bin`;
const K1_EBOOT = `${DIR}/deploy-162/eboot-k1.bin`;
const ENV_G1 = 'LLAMA_COMPACT_KPOOL=1\nLLAMA_PREAD_THREADS=4\nLLAMA_MOE_SPAN_GAP=1\n\n';
const ENV_N4 = 'LLAMA_COMPACT_KPOOL=1\nLLAMA_PREAD_THREADS=4\n\n';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const enc = encodeURIComponent;

const WORDS = ('ability able about above across act add admit affect afford agree air allow almost alone along already also always among amount animal another answer appear area argue arm around arrive art article ask attention away ball bank base beautiful begin below benefit between billion bit body book born budget build business buy call camera campaign cancer candidate capital car career carry center century certain chair challenge chance change character charge check child choice choose church citizen city claim class clean clear client clock close coach cold collect college color come common community company compare computer concern condition conference confirm consider contain content continue control cool corner cost could count country course cover create credit crime cultural current customer cut damage danger dark data daughter dead deal death decide decision deep defense degree demand democracy describe design desire detail determine develop device die difference difficult dinner direct doctor dog door doubt draw dream drive drop dry during each early earth ease east easy edge education effort egg eight either electric strong street structure student study stuff style subject success sudden suffer summer sun supply support sure surface sweet system table talk tax teacher team technology television tell ten term terrible text than thank theory there thick thin thing think third those though thought thousand threat three through throw thus ticket time tiny tip tired title today together token tomorrow tone tonight too tool top topic total touch tour toward town track trade traditional training travel treat tree trip trouble true trust try turn twelve twenty type typical unable under understand union unit university upon use used useful user usual value various very view village visit voice vote wait walk wall want war watch water wave way weak weapon wear weather week weight welcome west western what when whether which while white whole whose wide wife wild will win wind window wine wing winner winter wish within without woman wonder wood word work world worry worth write yard year yellow yes yesterday yet you young your yourself').split(/\s+/);
const mkPrefix = (n) => { const w = []; for (let i = 0; i < n; i++) w.push(WORDS[(i * 7919) % WORDS.length]); return w.join(' '); };
const sys = 'You are a helpful coding agent. ' + mkPrefix(4000);
const reqBody = { model: 'x', messages: [{ role: 'system', content: sys }, { role: 'user', content: 'Reply with exactly one word: ready.' }], max_tokens: 8, temperature: 0, chat_template_kwargs: { enable_thinking: false } };

const T0 = Date.now();
const log = (...a) => console.log(`[${String(Math.round((Date.now() - T0) / 1000)).padStart(4)}s]`, ...a);
const out = { ts: new Date().toISOString(), change: 'k6c G1 mini-gate (SPAN_GAP=1 on k6c eboot)', phases: {} };
const save = () => fs.writeFileSync(`${DIR}/bench/gate-k6c-g1.json`, JSON.stringify(out, null, 1));

async function jfetch(url, opts = {}, t = 20000) {
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(t) });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url.slice(0, 80)}: ${text.slice(0, 150)}`);
  return text;
}
async function health() { try { const r = await fetch(`${API}/health`, { signal: AbortSignal.timeout(4000) }); return r.ok; } catch { return false; } }
async function appLog() { return jfetch(`${MGR}/api/text?path=${enc('/data/PS5LM/app.log')}`, {}, 30000); }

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

(async () => {
  fs.writeFileSync(`${DIR}/bench/gate-k6c-g1.log`, `G1 mini-gate start ${out.ts}\n`);
  try {
    // 1. deploy k6c eboot + G1 env
    log('--- deploy k6c eboot + env SPAN_GAP=1 ---');
    await quitAndWait();
    const upSize = await uploadFile(DEST_TITLE, 'eboot.bin', K6C_EBOOT);
    await uploadFile('/data/PS5LM', 'env.txt', null, ENV_G1);
    const bootS = await launchAndWait();
    out.phases.deploy = { boot_to_ready_s: bootS, eboot_bytes: upSize };

    // 2. verify
    const list = JSON.parse(await jfetch(`${MGR}/api/list?path=${enc(DEST_TITLE)}`));
    const eb = (list.entries || []).find((e) => e.name === 'eboot.bin');
    const logTxt = await appLog();
    const envLines = logTxt.split('\n').filter((l) => /ps5lm-app: env /.test(l)).slice(-4);
    const envOk = envLines.some((l) => l.includes('LLAMA_MOE_SPAN_GAP=1'));
    const ebootOk = eb && eb.size === upSize;
    const m = logTxt.match(/memory when ready:[^\n]*?pool free ([\d.]+) GiB/);
    out.phases.verify = { env_lines: envLines, env_ok: envOk, remote_eboot_size: eb && eb.size, eboot_ok: !!ebootOk, pool_free_gib: m ? +m[1] : null };
    log(`verify: env ${envOk ? 'OK' : 'MISMATCH'}, eboot ${ebootOk ? 'OK' : 'MISMATCH'}, pool ${m ? m[1] : '?'} GiB`);
    if (!envOk || !ebootOk) throw new Error('deploy verification failed');

    // 3. TTFT sample 1
    log('--- TTFT sample 1 (cold, first request) ---');
    out.phases.ttft1 = await timedStream('g1-cold-1');
    save();

    // 4. reboot (no redeploy) -> TTFT sample 2
    log('--- reboot -> TTFT sample 2 ---');
    await quitAndWait();
    const bootS2 = await launchAndWait();
    out.phases.reboot = { boot_to_ready_s: bootS2 };
    out.phases.ttft2 = await timedStream('g1-cold-2');
    save();

    // 5. verdict
    const t1 = out.phases.ttft1.ttft_ms, t2 = out.phases.ttft2.ttft_ms;
    const crit = 15700;
    const keep = t1 != null && t2 != null && t1 <= crit && t2 <= crit;
    out.verdict = keep ? 'KEEP (full gate follows)' : 'RESTORE k1+N4';
    out.baselines = { n4_band: [15849, 15858, 16034], k1_band: [17095, 17234, 17359, 17608], g2_gate: 17998 };
    console.log('\n================ G1 MINI-GATE ================');
    console.log(`TTFT samples: ${t1} / ${t2} ms   criterion: both <= ${crit}`);
    console.log(`N=4 band 15849-16034 (avg 15942) | k1 band 17095-17608 | G2 gate 17998`);
    console.log(`VERDICT: ${out.verdict}`);

    // 6. apply
    if (!keep) {
      log('--- restore k1 eboot + N=4 env ---');
      await quitAndWait();
      await uploadFile(DEST_TITLE, 'eboot.bin', K1_EBOOT);
      await uploadFile('/data/PS5LM', 'env.txt', null, ENV_N4);
      await launchAndWait();
      const list2 = JSON.parse(await jfetch(`${MGR}/api/list?path=${enc(DEST_TITLE)}`));
      const eb2 = (list2.entries || []).find((e) => e.name === 'eboot.bin');
      out.restored_eboot_size = eb2 && eb2.size;
      log(`restored: eboot ${eb2 && eb2.size} B (k1 = 105480112)`);
    }
    save();
    log('saved bench/gate-k6c-g1.json');
  } catch (e) {
    out.fatal = e.message;
    console.error('FATAL', e.message);
    save();
    process.exit(1);
  }
})().catch((e) => { console.error('FATAL', e.message); out.fatal = e.message; save(); process.exit(1); });
