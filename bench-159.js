'use strict';
// bench-159: system/tools-prefix reuse across conversations (the #159 win).
// Simulates the OpenCode pattern: conversation 1 establishes a ~9.3k-token system
// prefix; conversation 2 is a NEW conversation sharing only that prefix.
// On v0.11.1 conversation 2 re-prefills everything (get_reuse() -> n_past = 0).
// With 0095-0098 the pinned prefix checkpoint is restored -> near-instant TTFT.
// Usage: node bench-159.js <label> [full|b]
//   full = A (first conversation) + B (new conversation, same prefix) + C (repeat B)
//   b    = B only (for the post-restart persistence test, 0096)
const fs = require('fs');
const API = 'http://192.168.1.44:8081';
const DIR = 'D:/AIProjects/PS5LM';
const label = process.argv[2] || 'x';
const mode = process.argv[3] || 'full';
const T0 = Date.now();
const log = (...a) => console.log(`[${String(Math.round((Date.now() - T0) / 1000)).padStart(5)}s]`, ...a);

// ~9.3k-token system prompt: slice of the shared depth filler (~33.5k chars @ ~3.6 chars/tok)
const filler = fs.readFileSync(DIR + '/depth-filler.txt', 'utf8');
const SYSTEM = 'You are an expert assistant. Reference material follows.\n\n' + filler.slice(0, 33500) + '\n\nEnd of reference material. Answer user messages using your own knowledge.';

async function chat(sys, user, maxTokens) {
  const t = Date.now();
  const res = await fetch(`${API}/v1/chat/completions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'x',
      messages: [{ role: 'system', content: sys }, { role: 'user', content: user }],
      max_tokens: maxTokens, temperature: 0,
      chat_template_kwargs: { enable_thinking: false },
    }),
    signal: AbortSignal.timeout(1800000),
  });
  const j = await res.json();
  if (!res.ok) throw new Error('HTTP ' + res.status + ': ' + JSON.stringify(j).slice(0, 200));
  const tm = j.timings || {};
  const ttftMs = tm.prompt_ms != null ? tm.prompt_ms : (tm.prompt_per_second && tm.prompt_n ? Math.round(1000 * tm.prompt_n / tm.prompt_per_second) : null);
  return {
    wall_s: +((Date.now() - t) / 1000).toFixed(1),
    prompt_n: tm.prompt_n, cached_n: tm.cache_n != null ? tm.cache_n : null,
    prefill_tok_s: tm.prompt_per_second ? +tm.prompt_per_second.toFixed(1) : null,
    ttft_ms: ttftMs,
    content: j.choices && j.choices[0] ? String(j.choices[0].message.content).trim().slice(0, 40) : null,
  };
}

(async () => {
  log(`system prompt ~${SYSTEM.length} chars (~${Math.round(SYSTEM.length / 3.6)} tok est.), mode=${mode}`);
  const out = { label, mode, system_chars: SYSTEM.length };
  if (mode === 'full') {
    log('A: first conversation (full prefill expected on any build)...');
    out.A = await chat(SYSTEM, 'Say ok.', 8);
    log(`  A: prompt_n=${out.A.prompt_n} prefill=${out.A.prefill_tok_s} tok/s ttft=${out.A.ttft_ms} ms wall=${out.A.wall_s}s "${out.A.content}"`);
  }
  log('B: NEW conversation, same system prefix (the #159 measurement)...');
  out.B = await chat(SYSTEM, 'Say ready.', 8);
  log(`  B: prompt_n=${out.B.prompt_n} cached=${out.B.cached_n} prefill=${out.B.prefill_tok_s} tok/s ttft=${out.B.ttft_ms} ms wall=${out.B.wall_s}s "${out.B.content}"`);
  if (mode === 'full') {
    log('C: repeat of B (steady-state)...');
    out.C = await chat(SYSTEM, 'Say set.', 8);
    log(`  C: prompt_n=${out.C.prompt_n} cached=${out.C.cached_n} prefill=${out.C.prefill_tok_s} tok/s ttft=${out.C.ttft_ms} ms wall=${out.C.wall_s}s "${out.C.content}"`);
  }
  fs.writeFileSync(`${DIR}/bench/bench-159-${label}.json`, JSON.stringify(out, null, 1));
  const verdict = out.B.ttft_ms != null && out.B.ttft_ms < 30000 ? 'PREFIX-REUSE WORKING' : 'NO PREFIX REUSE (full re-prefill)';
  log(`[${label}] B ttft ${out.B.ttft_ms} ms -> ${verdict} -> bench-159-${label}.json`);
})().catch((e) => { console.error('BENCH-159 FAILED:', e.message); process.exit(1); });
