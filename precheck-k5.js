'use strict';
// Pre-deploy device state check: health, current args, env.txt, props.
const MGR = 'http://192.168.1.44:8888';
const API = 'http://192.168.1.44:8081';
const enc = encodeURIComponent;
async function txt(p) {
  const r = await fetch(`${MGR}/api/text?path=${enc(p)}`, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) return { err: r.status };
  return { content: await r.text(), version: r.headers.get('x-text-version') };
}
(async () => {
  const h = await fetch(`${API}/health`, { signal: AbortSignal.timeout(5000) }).then((r) => r.status).catch((e) => 'DOWN:' + e.message.slice(0, 40));
  console.log('health:', h);
  const args = await txt('/data/PS5LM/app-args.txt');
  console.log('--- app-args.txt ---');
  console.log(args.err ? 'ERR ' + args.err : JSON.stringify(args.content));
  const env = await txt('/data/PS5LM/env.txt');
  console.log('--- env.txt ---');
  console.log(env.err ? 'ERR ' + env.err : JSON.stringify(env.content));
  try {
    const p = await (await fetch(`${API}/props`, { signal: AbortSignal.timeout(10000) })).json();
    console.log('--- props ---');
    console.log('model:', p.model_path, '| n_ctx:', p.n_ctx, '| build:', p.build_info || p.build || '?');
  } catch (e) { console.log('props ERR:', e.message.slice(0, 60)); }
  // list /data/homebrew/PPSA99575 to see current eboot
  try {
    const l = await (await fetch(`${MGR}/api/list?path=${enc('/data/homebrew/PPSA99575')}`, { signal: AbortSignal.timeout(10000) })).json();
    const eb = (l.entries || []).find((e) => e.name === 'eboot.bin');
    console.log('--- remote eboot.bin ---');
    console.log(eb ? `size=${eb.size}` : 'NOT FOUND');
  } catch (e) { console.log('list ERR:', e.message.slice(0, 60)); }
})().catch((e) => { console.error('FATAL:', e.message); process.exit(1); });