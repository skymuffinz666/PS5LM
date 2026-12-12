// Push LLAMA_MOE_CACHE_TRACE into env.txt (idempotent), following exp2-moetrace.js pattern.
const MGR = 'http://192.168.1.44:8888';
const P = '/data/PS5LM/env.txt';
const LINE = 'LLAMA_MOE_CACHE_TRACE=/data/PS5LM/scratch/moe-cold-trace.bin';
(async () => {
  const res = await fetch(`${MGR}/api/text?path=${encodeURIComponent(P)}`);
  const content = await res.text();
  const version = res.headers.get('x-text-version');
  const lines = content.split('\n').filter((l) => l.trim() && !l.startsWith('#'));
  const i = lines.findIndex((l) => l.startsWith('LLAMA_MOE_CACHE_TRACE='));
  if (i >= 0) lines[i] = LINE; else lines.push(LINE);
  const body = lines.join('\n') + '\n';
  const q = version ? `&version=${encodeURIComponent(version)}` : '';
  const sv = await fetch(`${MGR}/api/text/save?path=${encodeURIComponent(P)}${q}`, {
    method: 'POST', headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body,
  });
  console.log('save:', sv.status, (await sv.text()).slice(0, 120));
  console.log('env now:', body.trim().split('\n').join(' | '));
})().catch((e) => { console.error('FATAL:', e.message); process.exit(1); });
