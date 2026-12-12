'use strict';
// APR init diagnostic probe: deploy the probe eboot (k1+k6c tree + LLAMA_APR_PROBE writes
// /data/PS5LM/apr-probe.txt at engine init), boot once, read the diagnostic, then redeploy
// the decided prod shape. The probe answers "why is the APR engine inactive?" - the engine
// is provably inactive (the N=4 pool effect: active=true would route fills through the
// engine's wave -> serial read_at fallback, ~38 s+ for the whale sweep, not the observed
// ~15.9 s). Inactive means either n_resolved==0 (sceKernelAprResolveFilepathsToIds failed
// for both files) or DirectMemory alloc failure. The llama logger drops lines inside the
// load-window pause, hence the plain-FILE channel.
// Usage: node probe-apr.js [k1|k6c]   (prod shape to redeploy afterwards; default k1)
const fs = require('fs');
const MGR = 'http://192.168.1.44:8888';
const API = 'http://192.168.1.44:8081';
const P_ELF = '/data/PS5LM/launch-PPSA99575.elf';
const DEST_TITLE = '/data/homebrew/PPSA99575';
const DIR = 'D:/AIProjects/PS5LM';
const WSL_BUILD = '\\\\wsl.localhost\\Ubuntu\\home\\skylar\\PS5LM\\build\\app-ps5\\title\\PPSA99575';
const PROBE_EBOOT = `${WSL_BUILD}/eboot.bin`;
const PROD = {
  k1:  { eboot: `${DIR}/deploy-162/eboot-k1.bin`,  env: 'LLAMA_COMPACT_KPOOL=1\nLLAMA_PREAD_THREADS=4\n\n', label: 'k1 + N=4' },
  k6c: { eboot: `${DIR}/deploy-162/eboot-k6c.bin`, env: 'LLAMA_COMPACT_KPOOL=1\nLLAMA_PREAD_THREADS=4\nLLAMA_MOE_SPAN_GAP=1\n\n', label: 'k6c + SPAN_GAP=1' },
};
const prodKey = (process.argv[2] === 'k6c') ? 'k6c' : 'k1';
const PROD_ENV_N4 = 'LLAMA_COMPACT_KPOOL=1\nLLAMA_PREAD_THREADS=4\nLLAMA_APR_PROBE=1\n\n';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const enc = encodeURIComponent;
const T0 = Date.now();
const log = (...a) => console.log(`[${String(Math.round((Date.now() - T0) / 1000)).padStart(4)}s]`, ...a);
const out = { ts: new Date().toISOString(), change: 'APR init diagnostic probe', prod_restore: prodKey, phases: {} };
const save = () => fs.writeFileSync(`${DIR}/bench/probe-apr.json`, JSON.stringify(out, null, 1));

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

(async () => {
  fs.writeFileSync(`${DIR}/bench/probe-apr.log`, `APR probe start ${out.ts}\n`);
  try {
    // 1. deploy probe eboot + probe env
    log(`--- deploy probe eboot + env (LLAMA_APR_PROBE=1) ---`);
    await quitAndWait();
    const probeSize = fs.statSync(PROBE_EBOOT).size;
    const upSize = await uploadFile(DEST_TITLE, 'eboot.bin', PROBE_EBOOT);
    await uploadFile('/data/PS5LM', 'env.txt', null, PROD_ENV_N4);
    out.phases.probe_deploy = { eboot_bytes: upSize, probe_eboot_local_bytes: probeSize };
    log(`probe eboot uploaded (${upSize} B local ${probeSize})`);
    if (upSize !== probeSize) throw new Error(`size mismatch remote ${upSize} vs local ${probeSize}`);
    const bootS = await launchAndWait();
    out.phases.probe_boot_s = bootS;
    log(`boot to ready: ${bootS}s`);

    // 2. read the diagnostic
    const probeTxt = await jfetch(`${MGR}/api/text?path=${enc('/data/PS5LM/apr-probe.txt')}`, {}, 30000);
    out.phases.apr_probe_txt = probeTxt;
    log('apr-probe.txt:\n' + probeTxt);

    // env lines sanity (probe env present?)
    const appLog = await jfetch(`${MGR}/api/text?path=${enc('/data/PS5LM/app.log')}`, {}, 30000);
    const envLines = appLog.split('\n').filter((l) => /ps5lm-app: env /.test(l)).slice(-5);
    out.phases.env_lines = envLines;
    log(`env lines: ${JSON.stringify(envLines)}`);

    // 3. restore the decided prod shape
    log(`--- restore prod shape: ${PROD[prodKey].label} ---`);
    await quitAndWait();
    await uploadFile(DEST_TITLE, 'eboot.bin', PROD[prodKey].eboot);
    await uploadFile('/data/PS5LM', 'env.txt', null, PROD[prodKey].env);
    const bootS2 = await launchAndWait();
    const list2 = JSON.parse(await jfetch(`${MGR}/api/list?path=${enc(DEST_TITLE)}`));
    const eb2 = (list2.entries || []).find((e) => e.name === 'eboot.bin');
    out.phases.restored = { eboot_size: eb2 && eb2.size, boot_s: bootS2, label: PROD[prodKey].label };
    log(`restored ${PROD[prodKey].label}: eboot ${eb2 && eb2.size} B, boot ${bootS2}s`);
    save();
    log('saved bench/probe-apr.json');
  } catch (e) {
    out.fatal = e.message;
    console.error('FATAL', e.message);
    // the probe file survives on disk even if the app crashed/hung - try to read it anyway
    try {
      const pt = await jfetch(`${MGR}/api/text?path=${enc('/data/PS5LM/apr-probe.txt')}`, {}, 30000);
      out.phases.apr_probe_txt_partial = pt;
      console.error('partial apr-probe.txt:\n' + pt);
    } catch (e2) { console.error('partial probe read failed: ' + e2.message); }
    // best-effort restore
    try {
      await quitAndWait();
      await uploadFile(DEST_TITLE, 'eboot.bin', PROD[prodKey].eboot);
      await uploadFile('/data/PS5LM', 'env.txt', null, PROD[prodKey].env);
      await launchAndWait();
      log('best-effort restore done');
    } catch (e2) { log('restore failed: ' + e2.message); }
    save();
    process.exit(1);
  }
})().catch((e) => { console.error('FATAL', e.message); out.fatal = e.message; save(); process.exit(1); });
