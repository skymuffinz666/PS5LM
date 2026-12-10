'use strict';
// Proper-depth driver: steady-state depth decode, combo vs golden.
// Phase A: depth-proper combo (server already runs combo - no restart needed)
// Phase B: push golden args, restart, depth-proper golden
// Phase C: verdict - keep combo (re-push + restart) or leave golden running
// Shared fixed filler (~40k real tokens) across both configs via depth-filler.txt.
const fs = require('fs');
const { execFileSync } = require('child_process');

const MGR = 'http://192.168.1.44:8888';
const API = 'http://192.168.1.44:8081';
const DIR = 'D:/AIProjects/PS5LM';
const P_ARGS = '/data/PS5LM/app-args.txt';
const P_ELF = '/data/PS5LM/launch-PPSA99575.elf';
const GOLDEN_LOCAL = DIR + '/qwen4-app-args.txt';
const COMBO_LOCAL = DIR + '/qwen4-app-args.combo.txt';

const T0 = Date.now();
const log = (...a) => console.log(`[${String(Math.round((Date.now() - T0) / 1000)).padStart(5)}s]`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const enc = encodeURIComponent;
const norm = (x) => x.replace(/\r\n/g, '\n');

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
async function mgrSaveText(p, content, version) {
  const q = version ? `&version=${enc(version)}` : '';
  const t = await jfetch(`${MGR}/api/text/save?path=${enc(p)}${q}`, {
    method: 'POST', headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body: content,
  });
  const j = JSON.parse(t);
  if (!j.ok) throw new Error(`text save ${p}: ${t.slice(0, 150)}`);
}
async function mgrCreateQuit() {
  try { await jfetch(`${MGR}/api/text/create?path=${enc('/data/PS5LM')}&name=quit`, { method: 'POST' }); }
  catch (e) { log('  quit create:', e.message.slice(0, 80)); }
  const list = JSON.parse(await jfetch(`${MGR}/api/list?path=${enc('/data/PS5LM')}`));
  if (!(list.entries || []).some((e) => e.name === 'quit')) throw new Error('quit file not present');
}
async function mgrLaunch() {
  const t = await jfetch(`${MGR}/api/launch-elf`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `path=${enc(P_ELF)}`,
  });
  log('  launch-elf:', t.slice(0, 60));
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
async function pushArgsAndRestart(content, tag) {
  const { version } = await mgrGetText(P_ARGS);
  await mgrSaveText(P_ARGS, content, version);
  const back = (await mgrGetText(P_ARGS)).content;
  if (norm(back) !== norm(content)) throw new Error(`args readback mismatch for ${tag}`);
  log(`  args[${tag}] pushed+verified; restarting`);
  await mgrCreateQuit();
  if (!(await waitDown())) throw new Error('server did not stop');
  await sleep(3000);
  await mgrLaunch();
  if (!(await waitUp())) throw new Error('boot failed');
  await sleep(3000);
  const app = (await mgrGetText('/data/PS5LM/app.log')).content;
  if (/GGML_ASSERT|out of memory|ErrorOutOfDeviceMemory|failed to create|bad_alloc|unknown argument|invalid argument/.test(app)) {
    throw new Error('error patterns in boot log');
  }
  log(`  rebooted ok (version ${(app.match(/version ([\d.]+)/) || [])[1]})`);
}
function runProper(label) {
  log(`=== depth-proper ${label} ===`);
  const out = execFileSync('node', [DIR + '/depth-proper.js', label], { encoding: 'utf8', timeout: 2400000 });
  process.stdout.write(out);
}

(async () => {
  // sanity: server up, args == combo
  if (!(await health())) throw new Error('server not healthy at start');
  const cur = (await mgrGetText(P_ARGS)).content;
  const combo = fs.readFileSync(COMBO_LOCAL, 'utf8');
  if (norm(cur) !== norm(combo)) throw new Error('console args are not the combo file - unexpected state, aborting');
  log('server healthy, running combo args');

  // phase A: combo proper (no restart)
  runProper('combo');

  // phase B: golden proper
  const golden = fs.readFileSync(GOLDEN_LOCAL, 'utf8');
  await pushArgsAndRestart(golden, 'golden-proper');
  runProper('golden');

  // phase C: verdict
  const comboJ = JSON.parse(fs.readFileSync(DIR + '/bench/bench-depth-proper-combo.json', 'utf8'));
  const goldenJ = JSON.parse(fs.readFileSync(DIR + '/bench/bench-depth-proper-golden.json', 'utf8'));
  const cHot = comboJ.samples[1].decode_tok_s, gHot = goldenJ.samples[1].decode_tok_s;
  const cCold = comboJ.samples[0].decode_tok_s, gCold = goldenJ.samples[0].decode_tok_s;
  log(`depth-proper: combo cold ${cCold} hot ${cHot} (avg ${comboJ.avg}) | golden cold ${gCold} hot ${gHot} (avg ${goldenJ.avg})`);
  const keepCombo = cHot >= gHot - 1.5 && cCold >= gCold - 3;
  if (keepCombo) {
    log('VERDICT: combo holds at depth -> re-installing combo as production');
    await pushArgsAndRestart(combo, 'combo-final');
    const r = await fetch(`${API}/v1/chat/completions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'x', messages: [{ role: 'user', content: 'Say ok.' }], max_tokens: 8, temperature: 0, chat_template_kwargs: { enable_thinking: false } }),
      signal: AbortSignal.timeout(120000),
    });
    log('final sanity:', r.ok ? 'ok' : 'HTTP ' + r.status);
    log('PRODUCTION = combo (n-min 24 + n-max 128). Rollback: app-args.golden-rollback.txt on console / qwen4-app-args.txt local');
  } else {
    log('VERDICT: combo regressed at depth -> leaving golden running (already installed)');
    log('PRODUCTION = golden. Combo numbers recorded for the report.');
  }
  log('PROPER-DEPTH DRIVER COMPLETE');
})().catch((e) => { console.error('DRIVER ERROR:', e.message); process.exit(1); });
