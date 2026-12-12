'use strict';
// Lever-10 anchor-coverage validation driver (pre-written 2026-12-11, gated on lever-2 mtmd fix).
// Validates 0103 shared-prefix anchors across OpenCode's cwd/env/date prefix variants.
//
// PREREQ: server armed with --sys-cache-dir /data/PS5LM/syscache --sys-cache-anchors 4
//         (one push of qwen4-app-args.ub512-syscache.txt + --sys-cache-anchors 4, one restart).
// PROTOCOL: conv A in cwd1 (seeds the anchor at the shared-prefix divergence) ->
//           conv B in cwd2 (different cwd, same system+tools) ->
//           conv C with different env/date tail. Expect sub-second TTFT on B and C
//           vs full re-prefill on A. The anchor is learned from A's divergence point.
//
// Usage: node anchor-coverage.js [basePrefixFile]
//   basePrefixFile: a file holding the shared ~5.7k-token system+tools prefix (default: built-in stub).
//   Env: PS5LM_HOST (default 192.168.1.44).
const API = `http://${process.env.PS5LM_HOST || '192.168.1.44'}:8081`;
const fs = require('fs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Representative shared system+tools prefix. Replace with the real OpenCode prefix by
// passing a basePrefixFile. The tail variants below are what differ across cwd/env/date.
const STUB_PREFIX = [
  'You are an expert coding assistant running inside OpenCode on a PS5-hosted llama.cpp server.',
  'You have tools: bash, read, write, edit, glob, grep. Use them to answer.',
  'Always confirm file paths are absolute. Never guess credentials.',
  'Reason step by step. Prefer minimal diffs. Quote file:line when citing code.',
  'The current working directory is provided in the <env> block below.',
  'Project memory lives under the AGENTS directory referenced in <env>.',
].join('\n') + '\n' + ('padding line to reach a realistic prefix length. '.repeat(220));

function variant(prefix, cwd, env, date) {
  return `${prefix}\n<env>\ncwd=${cwd}\nenv=${env}\ndate=${date}\n</env>\n`;
}

async function ttft(label, systemText, userText) {
  const t0 = Date.now();
  const r = await fetch(`${API}/v1/chat/completions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'x',
      messages: [{ role: 'system', content: systemText }, { role: 'user', content: userText }],
      max_tokens: 16, temperature: 0, stream: true,
      chat_template_kwargs: { enable_thinking: false },
    }),
    signal: AbortSignal.timeout(300000),
  });
  // read until first content delta
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let first = null;
  while (first === null) {
    const { value, done } = await reader.read();
    if (done) break;
    const chunk = dec.decode(value, { stream: true });
    if (/data:\s*\[?/.test(chunk) && chunk.includes('content')) first = Date.now();
  }
  reader.releaseLock();
  const ms = first ? first - t0 : Date.now() - t0;
  console.log(`${label}: TTFT ${ms} ms`);
  return ms;
}

(async () => {
  const prefixFile = process.argv[2];
  const prefix = prefixFile && fs.existsSync(prefixFile) ? fs.readFileSync(prefixFile, 'utf8') : STUB_PREFIX;
  const user = 'List the first three files in the current directory using the bash tool.';

  console.log('--- conv A: cwd1 (seeds anchor) ---');
  const a = await ttft('A cwd1', variant(prefix, '/home/dev/proj-alpha', 'dev', '2026-12-11'), user);
  await sleep(2000);
  console.log('--- conv B: cwd2 (different cwd, same prefix) ---');
  const b = await ttft('B cwd2', variant(prefix, '/home/dev/proj-beta', 'dev', '2026-12-11'), user);
  await sleep(2000);
  console.log('--- conv C: different env/date tail ---');
  const c = await ttft('C env/date', variant(prefix, '/home/dev/proj-alpha', 'prod', '2026-12-12'), user);

  console.log('\nVERDICT:');
  console.log(`  A (seed, full prefill): ${a} ms`);
  console.log(`  B (cwd variant):        ${b} ms  ${b < 1000 ? 'SUB-SECOND ✓ anchor hit' : 'FULL RE-PREFILL ✗'}`);
  console.log(`  C (env/date variant):   ${c} ms  ${c < 1000 ? 'SUB-SECOND ✓ anchor hit' : 'FULL RE-PREFILL ✗'}`);
  const pass = b < 1000 && c < 1000;
  console.log(pass ? 'PASS: anchors cover cwd + env/date variants.' : 'FAIL: anchors did not cover variants.');
  process.exit(pass ? 0 : 1);
})().catch((e) => { console.error('FATAL', e.message); process.exit(2); });