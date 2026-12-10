'use strict';
// confirm-ub256: second-run confirmation of the -ub 256 result + regression battery ON ub256.
// Gates (vs same-session base-rerun): depth cold >= 26.9, hot >= 29.2, headroom >= 0.75, regression passed.
// If all pass -> leaves the console running ub256 (ADOPT-READY). If any fail -> restores production args.
const fs = require('fs');
const { spawn } = require('child_process');

const MGR = 'http://192.168.1.44:8888';
const API = 'http://192.168.1.44:8081';
const DIR = 'D:/AIProjects/PS5LM';
const LOGDIR = DIR + '/variant-logs';
const PROD_LOCAL = DIR + '/qwen4-app-args.moe7168.txt';
const UB256_LOCAL = DIR + '/sprint-args-ub256.txt';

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
async function jjson(url, opts, timeoutMs) { return JSON.parse(await jfetch(url, opts, timeoutMs)); }
async function mgrGetText(p) {
  const res = await fetch(`${MGR}/api/text?path=${enc(p)}`, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`text get ${p}: HTTP ${res.status}`);
  return { content: await res.text(), version: res.headers.get('x-text-version') };
}
async function mgrSaveText(p, content, version) {
  const q = version ? `&version=${enc(version)}` : '';
  const t = await jfetch(`${MGR}/api/text/save?path=${enc(p)}${q}`, { method: 'POST', headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body: content });
  const j = JSON.parse(t);
  if (!j.ok) throw new Error(`text save ${p}: ${t.slice(0, 150)}`);
}
async function pushArgs(content, tag) {
  const { version } = await mgrGetText('/data/PS5LM/app-args.txt');
  await mgrSaveText('/data/PS5LM/app-args.txt', content, version);
  const back = (await mgrGetText('/data/PS5LM/app-args.txt')).content;
  if (norm(back) !== norm(content)) throw new Error(`args readback mismatch for ${tag}`);
  log(`  args[${tag}] pushed+verified`);
}
async function mgrCreateQuit() {
  try { await jfetch(`${MGR}/api/text/create?path=${enc('/data/PS5LM')}&name=quit`, { method: 'POST' }); }
  catch (e) { log('  quit create:', e.message.slice(0, 100)); }
  const list = await jjson(`${MGR}/api/list?path=${enc('/data/PS5LM')}`);
  if (!(list.entries || []).some((e) => e.name === 'quit')) throw new Error('quit file not present after create');
}
async function mgrLaunch() {
  const t = await jfetch(`${MGR}/api/launch-elf`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `path=${enc('/data/PS5LM/launch-PPSA99575.elf')}` });
  log('  launch-elf:', t.slice(0, 80));
}
async function health() { try { const r = await fetch(`${API}/health`, { signal: AbortSignal.timeout(4000) }); return r.ok; } catch { return false; } }
async function waitDown(maxMs = 240000) { const end = Date.now() + maxMs; while (Date.now() < end) { if (!(await health())) return true; await sleep(3000); } return false; }
async function waitUp(maxMs = 600000) { const end = Date.now() + maxMs; while (Date.now() < end) { if (await health()) return true; await sleep(8000); } return false; }
async function metrics() {
  const t = await jfetch(`${API}/metrics`, {}, 15000);
  const m = {};
  for (const line of t.split('\n')) { const mt = line.match(/^llamacpp:(\S+)\s+(\S+)/); if (mt) m[mt[1]] = parseFloat(mt[2]); }
  return m;
}
async function chat(body, timeoutMs = 600000) {
  return jjson(`${API}/v1/chat/completions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, timeoutMs);
}
const chatSimple = (content, maxTokens) => chat({ model: 'x', messages: [{ role: 'user', content }], max_tokens: maxTokens, temperature: 0, chat_template_kwargs: { enable_thinking: false } });
async function stopServer() { await mgrCreateQuit(); if (!(await waitDown())) throw new Error('server did not end within 4 min'); await sleep(3000); }
async function launchCheck(tag) {
  await mgrLaunch();
  if (!(await waitUp())) throw new Error('server did not come up within 10 min');
  await sleep(3000);
  const app = (await mgrGetText('/data/PS5LM/app.log')).content;
  fs.writeFileSync(`${LOGDIR}/confirm-${tag}-boot.log`, app);
  if (/GGML_ASSERT|out of memory|ErrorOutOfDeviceMemory|failed to create|bad_alloc/.test(app)) throw new Error('error patterns in boot log');
  const badArg = (app.match(/unknown argument|invalid argument|error: invalid value/gi) || []).length;
  if (badArg) throw new Error('argument rejection in boot log');
  const hr = (app.match(/memory when ready:.*?pool free ([\d.]+) GiB/) || [])[1];
  log(`  booted ok, pool free @ready: ${hr || '?'} GiB`);
  return hr ? parseFloat(hr) : null;
}

const PROMPTS = {
  prose: 'Explain in detail how NVMe solid-state drives work: NAND flash cells, pages and blocks, wear leveling, garbage collection, and error correction. Be thorough and technical.',
  code: 'Repeat the following TypeScript code block exactly three times verbatim, then stop:\n\n```typescript\nfunction parseInput(input: string): number {\n  if (input == null) {\n    throw new TypeError("input must not be null");\n  }\n  const trimmed = input.trim();\n  if (trimmed.length === 0) {\n    return 0;\n  }\n  const value = Number(trimmed);\n  if (Number.isNaN(value)) {\n    throw new RangeError("input is not a number: " + trimmed);\n  }\n  if (value < -1000000 || value > 1000000) {\n    throw new RangeError("input out of bounds: " + trimmed);\n  }\n  return value;\n}\n\nfunction stringifyInput(value: number): string {\n  if (!Number.isFinite(value)) {\n    return "null";\n  }\n  return value.toFixed(2);\n}\n```\n',
};
async function decodeBench() {
  const out = {}; const snaps = {};
  snaps.m0 = await metrics(); await sleep(1500);
  for (const name of ['prose', 'code']) {
    await chatSimple(PROMPTS[name], 64);
    await chatSimple(PROMPTS[name], 256);
    const j = await chatSimple(PROMPTS[name], 256);
    out[name] = { tok_s: j.timings ? +j.timings.predicted_per_second.toFixed(1) : null, n: j.timings ? j.timings.predicted_n : null };
    await sleep(2000);
    snaps[name === 'prose' ? 'm1' : 'm2'] = await metrics();
  }
  return { out, snaps };
}
function depthProper(label) {
  return new Promise((resolve, reject) => {
    const p = spawn('node', [DIR + '/depth-proper.js', label], { cwd: DIR });
    let err = '';
    p.stderr.on('data', (d) => { err += d; });
    p.stdout.on('data', (d) => process.stdout.write('  [depth] ' + d));
    p.on('close', (code) => {
      if (code !== 0) return reject(new Error('depth-proper exit ' + code + ': ' + err.slice(0, 200)));
      try { resolve(JSON.parse(fs.readFileSync(`${DIR}/bench/bench-depth-proper-${label}.json`, 'utf8'))); } catch (e) { reject(e); }
    });
  });
}

(async () => {
  const ub256 = fs.readFileSync(UB256_LOCAL, 'utf8');
  if (!/-ub\r?\n256/.test(ub256)) throw new Error('sprint-args-ub256.txt does not contain -ub 256');

  log('=== confirm run: ub256 ===');
  const result = { variant: 'ub256-confirm' };
  let adoptReady = false;
  try {
    await pushArgs(ub256, 'ub256-confirm');
    await stopServer();
    result.headroom = await launchCheck('ub256-confirm');
    await chatSimple('Say ok.', 8);

    // shallow
    const db = await decodeBench();
    result.prose = db.out.prose.tok_s; result.code = db.out.code.tok_s;
    log(`  shallow: prose ${result.prose} code ${result.code}`);

    // regression battery ON ub256 (fills the sprint's gap)
    const reg = {};
    const r391 = await chat(JSON.parse(fs.readFileSync(DIR + '/test-391.json', 'utf8')), 300000);
    reg.c391 = r391.choices && r391.choices[0] ? String(r391.choices[0].message.content).trim().slice(0, 10) : null;
    const rt = await chat(JSON.parse(fs.readFileSync(DIR + '/test-toolcall.json', 'utf8')), 300000);
    reg.tools = rt.choices && rt.choices[0] && rt.choices[0].message.tool_calls ? rt.choices[0].message.tool_calls[0].function.name : 'NONE';
    const rv = await chat(JSON.parse(fs.readFileSync(DIR + '/test-vision-request.json', 'utf8')), 300000);
    reg.vision = rv.choices && rv.choices[0] ? String(rv.choices[0].message.content).trim().slice(0, 30) : null;
    reg.passed = (reg.c391 === '391' && reg.tools === 'get_weather' && /red/i.test(String(reg.vision)));
    result.regression = reg;
    log(`  regression: 391=${reg.c391} tools=${reg.tools} vision="${reg.vision}" -> ${reg.passed ? 'passed' : 'FAILED'}`);

    // depth confirmation
    const dp = await depthProper('ub256-confirm');
    result.depth_cold = dp.samples[0].decode_tok_s;
    result.depth_hot = dp.samples[1].decode_tok_s;
    result.depth_prefill_cold = dp.samples[0].prefill_tok_s;
    log(`  depth: cold ${result.depth_cold} hot ${result.depth_hot} prefill40k ${result.depth_prefill_cold}`);

    // gates vs same-session base-rerun (cold 27.9 / hot 30.2 / prefill40k 78.1, headroom 0.81)
    const gates = {
      depth_cold: result.depth_cold >= 26.9,
      depth_hot: result.depth_hot >= 29.2,
      headroom: result.headroom >= 0.75,
      regression: reg.passed === true,
    };
    result.gates = gates;
    adoptReady = Object.values(gates).every(Boolean);
    log(`  gates: ${JSON.stringify(gates)} -> ${adoptReady ? 'ADOPT-READY (console left on ub256)' : 'GATE FAIL (reverting to production)'}`);
  } catch (e) {
    result.error = e.message;
    log('  CONFIRM FAILED:', e.message, '-> reverting to production');
  }

  if (!adoptReady) {
    try {
      const prod = fs.readFileSync(PROD_LOCAL, 'utf8');
      await pushArgs(prod, 'prod-restore');
      await stopServer();
      await launchCheck('prod-restore');
      const smoke = await chatSimple('Reply with exactly: ready', 8);
      log(`  production restored. smoke: "${String(smoke.choices && smoke.choices[0] ? smoke.choices[0].message.content : '').trim().slice(0, 30)}"`);
    } catch (e2) {
      log('FATAL: production restore failed - manual intervention needed:', e2.message);
      fs.writeFileSync(`${LOGDIR}/confirm-ub256.json`, JSON.stringify(result, null, 1));
      process.exit(2);
    }
  }
  fs.writeFileSync(`${LOGDIR}/confirm-ub256.json`, JSON.stringify(result, null, 1));
  log(adoptReady ? 'CONFIRM COMPLETE: ADOPT-READY, console running ub256' : 'CONFIRM COMPLETE: reverted to production');
})().catch((e) => { console.error('CONFIRM ERROR:', e); process.exit(1); });
