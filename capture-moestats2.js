// Long load (~7k tok) then read /data/PS5LM/moe-stats2.txt (mid-run DUMP lines).
(async () => {
const para = 'The quick brown fox jumps over the lazy dog. '.repeat(400);
const r = await fetch('http://192.168.1.44:8081/v1/chat/completions', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ messages: [{ role: 'system', content: 'You are concise.' }, { role: 'user', content: para + ' Summarize in one word.' }], max_tokens: 16, stream: false }),
});
console.log('chat', r.status);
const j = await r.json().catch(() => ({}));
console.log('usage', JSON.stringify(j.usage || {}));
const s = await fetch('http://192.168.1.44:8888/api/text?path=' + encodeURIComponent('/data/PS5LM/moe-stats2.txt'));
console.log('=== moe-stats2.txt ===');
console.log(await s.text());
})().catch((e) => console.error('FATAL', e.message));
