// Fixed ~7k-tok prompt; print prompt_ms + cached_tokens (prefill timing).
(async () => {
  const para = 'The quick brown fox jumps over the lazy dog. '.repeat(700) + ' seed-' + Date.now() + '-' + Math.random();
  const t0 = Date.now();
  const r = await fetch('http://192.168.1.44:8081/v1/chat/completions', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: [{ role: 'system', content: 'You are concise.' }, { role: 'user', content: para + ' Summarize in one word.' }], max_tokens: 16, stream: false }),
  });
  const j = await r.json().catch(() => ({}));
  const tm = j.timings || {};
  console.log('chat', r.status, 'wall_ms', Date.now() - t0);
  console.log('prompt_tokens', j.usage?.prompt_tokens, 'cached', j.usage?.prompt_tokens_details?.cached_tokens);
  console.log('prompt_ms', tm.prompt_ms, 'prompt_per_second', tm.prompt_per_second, 'eval_ms', tm.predicted_ms);
})().catch((e) => console.error('FATAL', e.message));
