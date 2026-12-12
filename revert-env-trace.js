'use strict';
// Revert env.txt to prod (LLAMA_COMPACT_KPOOL=1 only), dropping LLAMA_MOE_CACHE_TRACE.
// Mirrors push-env-trace.js. Trailing \n = blank last line (loader drops it) per env.txt gotcha.
const MGR = 'http://192.168.1.44:8888';
const P = '/data/PS5LM/env.txt';
(async () => {
  const h = await fetch('http://192.168.1.44:8081/health', { signal: AbortSignal.timeout(4000) }).then((r) => r.ok).catch(() => false);
  console.log('device health:', h);
  const res = await fetch(`${MGR}/api/text?path=${encodeURIComponent(P)}`);
  if (!res.ok) { console.log('read env HTTP', res.status, (await res.text()).slice(0, 150)); process.exit(1); }
  const content = await res.text();
  const version = res.headers.get('x-text-version');
  console.log('env.txt BEFORE:', JSON.stringify(content));
  const lines = content.split('\n').filter((l) => l.trim() && !l.startsWith('#') && !l.startsWith('LLAMA_MOE_CACHE_TRACE='));
  const body = lines.join('\n') + '\n';
  const q = version ? `&version=${encodeURIComponent(version)}` : '';
  const sv = await fetch(`${MGR}/api/text/save?path=${encodeURIComponent(P)}${q}`, {
    method: 'POST', headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body,
  });
  console.log('save:', sv.status, (await sv.text()).slice(0, 120));
  const chk = await (await fetch(`${MGR}/api/text?path=${encodeURIComponent(P)}`)).text();
  console.log('env.txt AFTER:', JSON.stringify(chk));
})().catch((e) => { console.error('FATAL:', e.message); process.exit(1); });
