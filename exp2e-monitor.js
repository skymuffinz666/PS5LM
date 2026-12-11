// Monitor moe-trace.txt + moe-stats.txt sizes live during a load + after quit.
const MGR = 'http://192.168.1.44:8888';
const sizes = async () => {
  const r = await fetch(`${MGR}/api/list?path=${encodeURIComponent('/data/PS5LM/scratch')}`);
  const j = await r.json();
  const g = (n) => (j.entries || []).find((e) => e.name === n);
  return { trace: g('moe-trace.txt')?.size ?? '?', stats: g('moe-stats.txt')?.size ?? '?' };
};
const load = async () => {
  const res = await fetch('http://192.168.1.44:8081/v1/chat/completions', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: [
      { role: 'system', content: 'You are a concise assistant.' },
      { role: 'user', content: 'Write exactly 40 words about the sea.' },
    ], max_tokens: 64, stream: false }),
  });
  return res.status;
};
(async () => {
  console.log('t0 sizes:', JSON.stringify(await sizes()));
  const p = load();
  for (let i = 1; i <= 10; i++) {
    await new Promise((r) => setTimeout(r, 4000));
    console.log(`+${i * 4}s`, JSON.stringify(await sizes()));
  }
  console.log('load status:', await p);
  // quit (create the quit file, as exp2d does)
  await fetch(`${MGR}/api/text/create?path=${encodeURIComponent('/data/PS5LM')}&name=quit`, { method: 'POST' }).catch(() => {});
  for (let i = 1; i <= 8; i++) {
    await new Promise((r) => setTimeout(r, 4000));
    console.log(`quit+${i * 4}s`, JSON.stringify(await sizes()));
  }
})().catch((e) => console.error('FATAL:', e.message));
