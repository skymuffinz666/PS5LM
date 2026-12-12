'use strict';
// agent-turn: real ~63k-token agent-context confirmation bench (lever 3, 2026-12-11).
// Simulates an OpenCode-style agent turn at near-68k context: the whole depth filler
// (~227k chars, ~63k real tokens) wrapped as an agent system prefix, then:
//   A: first conversation (full prefill, ~9-10 min at ~110 tok/s) - control
//   B: NEW conversation sharing the prefix (prefix-cache hit) + 320-token generation
//      -> TTFT + depth decode tok/s under the candidate config (the confirmation metric)
//   C: repeat of B (steady state)
// Usage: node agent-turn.js <label>
const fs = require('fs');
const http = require('http');
const API = 'http://192.168.1.44:8081';
const DIR = 'D:/AIProjects/PS5LM';
const label = process.argv[2] || 'x';
const T0 = Date.now();
const log = (...a) => console.log(`[${String(Math.round((Date.now() - T0) / 1000)).padStart(5)}s]`, ...a);

const filler = fs.readFileSync(DIR + '/depth-filler.txt', 'utf8');
const SYSTEM = 'You are an expert coding assistant operating in an agent loop. The following reference material is the accumulated conversation history and tool output of the session. Use it as context.\n\n' + filler + '\n\nEnd of reference material. Now answer the user.';
log(`system prefix ${SYSTEM.length} chars (~${Math.round(SYSTEM.length / 3.6)} tok est.)`);

function chat(sys, user, maxTokens, timeoutMs = 2700000) {
  const body = JSON.stringify({
    model: 'x',
    messages: [{ role: 'system', content: sys }, { role: 'user', content: user }],
    max_tokens: maxTokens, temperature: 0,
    chat_template_kwargs: { enable_thinking: false },
  });
  const t = Date.now();
  return new Promise((resolve, reject) => {
    const data = body;
    const req = http.request({
      host: '192.168.1.44', port: 8081, path: '/v1/chat/completions', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) },
    }, (res) => {
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { buf += c; });
      res.on('end', () => {
        let j;
        try { j = JSON.parse(buf); } catch (e) { return reject(new Error('bad JSON: ' + buf.slice(0, 200))); }
        if (res.statusCode !== 200) return reject(new Error('HTTP ' + res.statusCode + ': ' + buf.slice(0, 200)));
        const tm = j.timings || {};
        const ttftMs = tm.prompt_ms != null ? tm.prompt_ms : (tm.prompt_per_second && tm.prompt_n ? Math.round(1000 * tm.prompt_n / tm.prompt_per_second) : null);
        resolve({
          wall_s: +((Date.now() - t) / 1000).toFixed(1),
          prompt_n: tm.prompt_n, cached_n: tm.cache_n != null ? tm.cache_n : null,
          prefill_tok_s: tm.prompt_per_second ? +tm.prompt_per_second.toFixed(1) : null,
          ttft_ms: ttftMs,
          decode_tok_s: tm.predicted_per_second ? +tm.predicted_per_second.toFixed(1) : null,
          predicted_n: tm.predicted_n,
          content_head: j.choices && j.choices[0] ? String(j.choices[0].message.content).trim().slice(0, 40) : null,
        });
      });
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error('inactivity timeout')));
    req.on('error', reject);
    req.end(data);
  });
}

(async () => {
  const out = { label, system_chars: SYSTEM.length };
  log('A: first conversation at ~63k context (full prefill)...');
  out.A = await chat(SYSTEM, 'Say ok.', 8);
  log(`  A: prompt_n=${out.A.prompt_n} prefill=${out.A.prefill_tok_s} tok/s ttft=${out.A.ttft_ms} ms`);
  log('B: NEW conversation, same prefix, 320-token generation (the agent-turn measurement)...');
  out.B = await chat(SYSTEM, 'Using the reference material, write a detailed technical summary of at least 300 words covering its main sections.', 320);
  log(`  B: prompt_n=${out.B.prompt_n} cached=${out.B.cached_n} ttft=${out.B.ttft_ms} ms decode=${out.B.decode_tok_s} tok/s (n=${out.B.predicted_n})`);
  log('C: repeat of B (steady state)...');
  out.C = await chat(SYSTEM, 'Using the reference material, write a detailed technical summary of at least 300 words covering its main sections.', 320);
  log(`  C: cached=${out.C.cached_n} ttft=${out.C.ttft_ms} ms decode=${out.C.decode_tok_s} tok/s`);
  fs.writeFileSync(`${DIR}/bench/bench-agent-turn-${label}.json`, JSON.stringify(out, null, 1));
  log(`[${label}] agent-turn done -> bench/bench-agent-turn-${label}.json`);
})().catch((e) => { console.error('AGENT-TURN FAILED:', e.message); process.exit(1); });