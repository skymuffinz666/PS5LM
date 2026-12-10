'use strict';
// Configure-only change (2026-12-10): --spec-ngram-mod-n-min 24 -> 32 on the
// 68k production config. No sprint: push args -> restart -> boot verification ->
// props/arithmetic checks -> ONE quick prose probe (informational, vs sprint
// base256 26.8 tok/s / 16.3% accept and nmin32 single-run 34.8 / 28.6%).
// Adoption of the sprint result already decided by user; this applies it.
const fs = require('fs');

const MGR = 'http://192.168.1.44:8888';
const API = 'http://192.168.1.44:8081';
const DIR = 'D:/AIProjects/PS5LM';
const P_ARGS = '/data/PS5LM/app-args.txt';
const P_ELF = '/data/PS5LM/launch-PPSA99575.elf';
const CANON = DIR + '/qwen4-app-args.ub256.txt';
const ROLLBACK_LOCAL = DIR + '/qwen4-app-args.68k-nmin24.txt';
const T0 = Date.now();
const log = (...a) => console.log(`[${String(Math.round((Date.now() - T0) / 1000)).padStart(4)}s]`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const enc = encodeURIComponent;
const squash = (x) => x.replace(/\r\n/g, '\n').replace(/\s+$/, '');

async function jfetch(url, opts = {}, timeoutMs = 20000) {
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(timeoutMs) });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url.slice(0, 90)}: ${text.slice(0, 180)}`);
  return text;
}
async function mgrGetText(p) {
  const res = await fetch(`${MGR}/api/text?path=${enc(p)}`, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`text get ${p}: HTTP ${res.status}`);
  return { content: await res.text(), version: res.headers.get('x-text-version') };
}
async function mgrList(dir) {
  const t = await jfetch(`${MGR}/api/list?path=${enc(dir)}`, {}, 20000);
  return JSON.parse(t);
}
async function health() {
  try { const r = await fetch(`${API}/health`, { signal: AbortSignal.timeout(4000) }); return r.ok; }
  catch { return false; }
}
async function waitDown(maxMs = 240000) {
  const end = Date.now() + maxMs;
  while (Date.now() < end) { if (!(await health())) return true; await sleep(3000); }
  return false;
}
async function waitUp(maxMs = 600000) {
  const end = Date.now() + maxMs;
  while (Date.now() < end) { if (await health()) return true; await sleep(8000); }
  return false;
}
async function metrics() {
  const t = await jfetch(`${API}/metrics`, {}, 15000);
  const m = {};
  for (const line of t.split('\n')) { const mt = line.match(/^llamacpp:(\S+)\s+(\S+)/); if (mt) m[mt[1]] = parseFloat(mt[2]); }
  return m;
}
async function chat(body, timeoutMs = 600000) {
  return JSON.parse(await jfetch(`${API}/v1/chat/completions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, timeoutMs));
}
const chatSimple = (content, maxTokens) => chat({ model: 'x', messages: [{ role: 'user', content }], max_tokens: maxTokens, temperature: 0, chat_template_kwargs: { enable_thinking: false } });

const PROSE = 'Explain in detail how NVMe solid-state drives work: NAND flash cells, pages and blocks, wear leveling, garbage collection, and error correction. Be thorough and technical.';

(async () => {
  // ---- 1. read current args, assert expected 68k/nmin24 baseline ----
  const cur = await mgrGetText(P_ARGS);
  const eol = cur.content.includes('\r\n') ? '\r\n' : '\n';
  if (!squash(cur.content).includes('-c' + eol + '69632'.replace(/\n/g, eol))) { /* normalized check below */ }
  const flat = squash(cur.content).replace(/\r\n/g, '\n');
  if (!/-c\n69632\n/.test(flat)) throw new Error('expected -c 69632 in current args - aborting');
  if (!/--spec-ngram-mod-n-min\n24\n/.test(flat)) throw new Error('expected n-min 24 in current args - aborting');
  fs.writeFileSync(ROLLBACK_LOCAL, cur.content);
  fs.writeFileSync(`${DIR}/sprint-ngram-args-nmin32-rollback.txt`, cur.content);
  log(`baseline saved (${ROLLBACK_LOCAL}); console args verified 68k/nmin24`);

  // ---- 2. build new args: n-min 24 -> 32 ----
  const marker = '--spec-ngram-mod-n-min' + eol + '24';
  if (!cur.content.includes(marker)) throw new Error('n-min marker not found verbatim');
  const safe = cur.content.replace(marker, '--spec-ngram-mod-n-min' + eol + '32');
  if (safe === cur.content) throw new Error('replace produced no change');
  if ((safe.match(/--spec-ngram-mod-n-min/g) || []).length !== 1) throw new Error('unexpected n-min count after replace');
  if (!squash(safe).includes('32')) throw new Error('sanity: 32 missing');

  // ---- 3. push + verify readback ----
  await jfetch(`${MGR}/api/text/save?path=${enc(P_ARGS)}${cur.version ? '&version=' + enc(cur.version) : ''}`, {
    method: 'POST', headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body: safe,
  });
  const back = await mgrGetText(P_ARGS);
  if (squash(back.content) !== squash(safe)) throw new Error('args readback mismatch');
  fs.writeFileSync(CANON, safe); // canonical local copy reconciled to nmin32
  log('args pushed+verified (console + canonical qwen4-app-args.ub256.txt)');

  // ---- 4. restart ----
  if (await health()) {
    try { await jfetch(`${MGR}/api/text/create?path=${enc('/data/PS5LM')}&name=quit`, { method: 'POST' }); } catch {}
    if (!(await waitDown())) throw new Error('server did not end within 4 min');
    await sleep(3000);
    const list = await mgrList('/data/PS5LM');
    if ((list.entries || []).some((e) => e.name === 'quit')) { log('stale quit deleted'); await jfetch(`${MGR}/api/delete`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'paths=' + enc('/data/PS5LM/quit') }); }
  }
  const list2 = await mgrList('/data/PS5LM');
  if ((list2.entries || []).some((e) => e.name === 'quit')) await jfetch(`${MGR}/api/delete`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'paths=' + enc('/data/PS5LM/quit') });
  await jfetch(`${MGR}/api/launch-elf`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'path=' + enc(P_ELF) });
  if (!(await waitUp())) throw new Error('server did not come up within 10 min');
  await sleep(3000);
  const app = (await mgrGetText('/data/PS5LM/app.log')).content;
  fs.writeFileSync(`${DIR}/variant-logs/configure-nmin32-boot.log`, app);
  if (/GGML_ASSERT|out of memory|ErrorOutOfDeviceMemory|failed to create|bad_alloc/.test(app)) throw new Error('error patterns in boot log');
  if (/unknown argument|invalid argument|error: invalid value/i.test(app)) throw new Error('argument rejection in boot log');
  const hr = (app.match(/memory when ready:.*?pool free ([\d.]+) GiB/) || [])[1];
  log(`booted ok, pool free @ready: ${hr || '?'} GiB`);

  // ---- 5. verify ----
  const props = await JSON.parse(await jfetch(`${API}/props`, {}, 15000));
  const nctx = props.default_generation_settings.n_ctx;
  log(`/props n_ctx=${nctx}`);
  if (nctx !== 69632) throw new Error('n_ctx mismatch');
  const spec = JSON.stringify(props.default_generation_settings).match(/ngram[^,}]*/g);
  log('spec settings in props: ' + (spec ? spec.join(' | ').slice(0, 300) : '(none visible)'));

  const arith = await chatSimple('What is 391 * 1? Reply with only the number.', 16);
  const arithTxt = arith.choices && arith.choices[0] ? arith.choices[0].message.content : '';
  log(`arithmetic: ${arithTxt.trim().slice(0, 40)}`);
  if (!/391/.test(arithTxt)) throw new Error('arithmetic check failed');

  // ---- 6. ONE quick prose probe (informational) ----
  await sleep(1500);
  await chatSimple(PROSE, 64);
  await chatSimple(PROSE, 256);
  const m1 = await metrics();
  const j = await chatSimple(PROSE, 256);
  await sleep(2000);
  const m2 = await metrics();
  const tok_s = j.timings ? +j.timings.predicted_per_second.toFixed(1) : null;
  const dAcc = (m2.spec_decode_num_accepted_tokens_total || 0) - (m1.spec_decode_num_accepted_tokens_total || 0);
  const dDra = (m2.spec_decode_num_draft_tokens_total || 0) - (m1.spec_decode_num_draft_tokens_total || 0);
  const accept = dDra ? +(100 * dAcc / dDra).toFixed(1) : null;
  const result = { when: new Date().toISOString(), change: 'n-min 24 -> 32 at -c 69632', headroom_gib: hr ? parseFloat(hr) : null, n_ctx: nctx, arithmetic: 'passed', prose_tok_s: tok_s, prose_accept_pct: accept, sprint_reference: { base256: { tok_s: 26.8, accept: 16.3 }, nmin32_single_run: { tok_s: 34.8, accept: 28.6 } } };
  fs.writeFileSync(`${DIR}/configure-nmin32-result.json`, JSON.stringify(result, null, 2));
  log(`PROBE prose ${tok_s} tok/s, accept ${accept}% (sprint ref: base 26.8/16.3%, nmin32 run 34.8/28.6%)`);
  log('CONFIGURE COMPLETE -> configure-nmin32-result.json');
})().catch((e) => { log('FATAL: ' + e.message); process.exit(1); });
