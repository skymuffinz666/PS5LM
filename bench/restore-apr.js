'use strict';
// Restore the console to APR production after an interrupted experiment.
// - app-args.txt <- production ARGS_A (so any future G1 rollback uses prod args)
// - clears leftover quit/apr-quit signal files
// - stops G1 if it is running and idle (never quits a running request)
// - launches APR production if not already up, verifies health + model
const MGR = 'http://192.168.1.44:8888';
const API = 'http://192.168.1.44:8081';
const APR_ELF = '/data/PS5LM/launch-apr-production.elf';
const APR_MODEL = '/app0/models/Qwen4-35B-A3B-UD-IQ2_XXS-00001-of-00002.gguf';
const G1_MODEL = '/data/PS5LM/models/Qwen4-35B-A3B-UD-IQ2_XXS-00001-of-00002.gguf';
const ARGS_A = `-m
/data/PS5LM/models/Qwen4-35B-A3B-UD-IQ2_XXS-00001-of-00002.gguf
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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const enc = encodeURIComponent;
async function jfetch(url, opts = {}, t = 20000) {
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(t) });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url.slice(0, 70)}: ${text.slice(0, 120)}`);
  return text;
}
async function health() { try { return (await fetch(`${API}/health`, { signal: AbortSignal.timeout(4000) })).ok; } catch { return false; } }
async function modelId() { return (JSON.parse(await jfetch(`${API}/v1/models`))).data[0].id; }
async function uploadText(name, content) {
  const size = Buffer.byteLength(content);
  const prep = JSON.parse(await jfetch(`${MGR}/api/upload/prepare`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'path=' + enc('/data/PS5LM') + '&src=' + enc(name) + '&total=' + size + '&count=1&rels=' + enc(name) + '&sizes=' + size + '&overwrite=1' }));
  if (!prep.task_id) throw new Error('upload prepare failed');
  await jfetch(`${MGR}/api/upload-file`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-WFM-Task-ID': String(prep.task_id), 'X-WFM-Path': enc('/data/PS5LM'), 'X-WFM-Rel': name, 'X-WFM-Size': String(size), 'X-WFM-Overwrite': '1' }, body: content }, 30000);
  await jfetch(`${MGR}/api/upload/finish?task_id=${prep.task_id}`, { method: 'POST' });
}
(async () => {
  await uploadText('app-args.txt', ARGS_A);
  for (const sig of ['quit', 'apr-quit']) {
    try { await jfetch(`${MGR}/api/delete`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'paths=' + enc('/data/PS5LM/' + sig) }); } catch {}
  }
  let h = await health();
  let id = h ? await modelId() : null;
  console.log('pre-state: health', h, 'model', id);
  if (h && id === G1_MODEL) {
    // G1 left running: stop it only if idle (no user traffic expected post-kill).
    const slots = JSON.parse(await jfetch(`${API}/slots`));
    if (slots.length === 1 && slots[0].is_processing === false) {
      await jfetch(`${MGR}/api/text/create?path=${enc('/data/PS5LM')}&name=quit`, { method: 'POST' });
      const end = Date.now() + 120000;
      while (Date.now() < end) { if (!(await health())) break; await sleep(3000); }
      console.log('G1 stopped:', !(await health()));
    } else console.log('G1 busy - leaving it running');
  }
  h = await health(); id = h ? await modelId() : null;
  if (!h || id !== APR_MODEL) {
    await jfetch(`${MGR}/api/launch-elf`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'path=' + enc(APR_ELF) }, 30000);
    const end = Date.now() + 600000;
    while (Date.now() < end) { if (await health()) break; await sleep(5000); }
  }
  const ok = (await health()) && (await modelId()) === APR_MODEL;
  const args = await jfetch(`${MGR}/api/text?path=${enc('/data/PS5LM/app-args.txt')}`, {}, 10000);
  console.log(ok ? 'RESTORED: APR production running; app-args.txt = production ARGS_A' : 'RESTORE VERIFY FAILED');
  console.log('app-args n-max 128 restored:', args.includes('--spec-ngram-mod-n-max\n128'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('RESTORE FAILED', e.message); process.exit(1); });
