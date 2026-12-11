// Unique ~7k prompt (prefill) + 64-token decode; report prefill + decode tok/s.
(async () => {
  const para = 'The quick brown fox jumps over the lazy dog. '.repeat(700) + ' seed-' + Date.now() + '-' + Math.random();
  const t0 = Date.now();
  const r = await fetch('http://192.168.1.44:8081/v1/chat/completions', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: [{ role: 'system', content: 'You are concise.' }, { role: 'user', content: para + ' Count from 1 to 64, one number per line.' }], max_tokens: 64, stream: false }),
  });
  const j = await r.json().catch(() => ({}));
  const tm = j.timings || {};
  const ct = j.usage?.completion_tokens;
  console.log('chat', r.status, 'wall_ms', Date.now() - t0);
  console.log('prompt_tokens', j.usage?.prompt_tokens, 'cached', j.usage?.prompt_tokens_details?.cached_tokens, 'completion_tokens', ct);
  console.log('prefill: prompt_ms', tm.prompt_ms, 'tok/s', tm.prompt_per_second);
  console.log('decode: predicted_ms', tm.predicted_ms, 'tok/s', tm.predicted_per_second, 'calc', ct && tm.predicted_ms ? (ct / (tm.predicted_ms / 1000)).toFixed(1) : '?');
})().catch((e) => console.error('FATAL', e.message));
