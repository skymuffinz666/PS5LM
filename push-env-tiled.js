// Push GGML_CPU_TILED_MM=*** into /data/PS5LM/env.txt (before the pad). Idempotent.
const MGR = 'http://192.168.1.44:8888';
const P = '/data/PS5LM/env.txt';
const LINE = 'GGML_CPU_TILED_MM=0';
(async () => {
  const res = await fetch(`${MGR}/api/text?path=${encodeURIComponent(P)}`);
  const content = await res.text();
  const version = res.headers.get('x-text-version');
  let lines = content.split('\n').filter((l) => l.trim() && !l.startsWith('#'));
  // drop any existing GGML_CPU_TILED_MM line, then insert before LLAMA_DUMMY_PAD
  lines = lines.filter((l) => !l.startsWith('GGML_CPU_TILED_MM='));
  const pad = lines.findIndex((l) => l.startsWith('LLAMA_DUMMY_PAD='));
  if (pad >= 0) lines.splice(pad, 0, LINE); else lines.push(LINE);
  const body = lines.join('\n') + '\n';
  const q = version ? `&version=${encodeURIComponent(version)}` : '';
  const sv = await fetch(`${MGR}/api/text/save?path=${encodeURIComponent(P)}${q}`, {
    method: 'POST', headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body,
  });
  console.log('save:', sv.status, (await sv.text()).slice(0, 120));
  console.log('env now:', body.trim().split('\n').join(' | '));
})().catch((e) => { console.error('FATAL:', e.message); process.exit(1); });