// Remove GGML_CPU_TILED_MM from /data/PS5LM/env.txt (restore tiled-on default). Idempotent.
const MGR = 'http://192.168.1.44:8888';
const P = '/data/PS5LM/env.txt';
(async () => {
  const res = await fetch(`${MGR}/api/text?path=${encodeURIComponent(P)}`);
  const content = await res.text();
  const version = res.headers.get('x-text-version');
  let lines = content.split('\n').filter((l) => l.trim() && !l.startsWith('#'));
  lines = lines.filter((l) => !l.startsWith('GGML_CPU_TILED_MM='));
  const body = lines.join('\n') + '\n';
  const q = version ? `&version=${encodeURIComponent(version)}` : '';
  const sv = await fetch(`${MGR}/api/text/save?path=${encodeURIComponent(P)}${q}`, {
    method: 'POST', headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body,
  });
  console.log('save:', sv.status, (await sv.text()).slice(0, 120));
  console.log('env now:', body.trim().split('\n').join(' | '));
})().catch((e) => { console.error('FATAL:', e.message); process.exit(1); });