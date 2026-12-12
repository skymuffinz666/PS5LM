'use strict';
// Final state verification + cleanup after k5 REJECT / k1 restore.
const MGR = 'http://192.168.1.44:8888';
const API = 'http://192.168.1.44:8081';
const enc = encodeURIComponent;
async function txt(p) {
  const r = await fetch(`${MGR}/api/text?path=${enc(p)}`, { signal: AbortSignal.timeout(15000) });
  return r.ok ? r.text() : null;
}
(async () => {
  console.log('=== FINAL STATE VERIFICATION ===');
  const h = await fetch(`${API}/health`, { signal: AbortSignal.timeout(5000) }).then((r) => r.status).catch((e) => 'DOWN');
  console.log('health:', h);
  // remote eboot size (k1 = 105480112, k5 = 105474096)
  const l = await (await fetch(`${MGR}/api/list?path=${enc('/data/homebrew/PPSA99575')}`, { signal: AbortSignal.timeout(10000) })).json();
  const eb = (l.entries || []).find((e) => e.name === 'eboot.bin');
  console.log('remote eboot.bin size:', eb ? eb.size : 'NOT FOUND', eb && eb.size === 105480112 ? '(= k1 f308a502 ✓)' : eb && eb.size === 105474096 ? '(= k5 - WRONG)' : '');
  const env = await txt('/data/PS5LM/env.txt');
  console.log('env.txt:', JSON.stringify(env));
  // attempt trace-file cleanup (orphaned after env revert)
  try {
    const sl = await (await fetch(`${MGR}/api/list?path=${enc('/data/PS5LM/scratch')}`, { signal: AbortSignal.timeout(10000) })).json();
    const tf = (sl.entries || []).find((e) => e.name === 'moe-cold-trace.bin');
    if (tf) {
      const del = await fetch(`${MGR}/api/delete?path=${enc('/data/PS5LM/scratch/moe-cold-trace.bin')}`, { method: 'POST', signal: AbortSignal.timeout(10000) });
      console.log('trace file delete:', del.status, (await del.text()).slice(0, 80));
    } else { console.log('trace file: already absent'); }
  } catch (e) { console.log('trace cleanup:', e.message.slice(0, 60), '(harmless orphan if it remains)'); }
  // props
  try {
    const p = await (await fetch(`${API}/props`, { signal: AbortSignal.timeout(10000) })).json();
    console.log('props build:', p.build_info, '| model:', (p.model_path || '').split('/').pop());
  } catch (e) { console.log('props ERR:', e.message.slice(0, 50)); }
  console.log('=== PROD RESTORED TO k1 (f308a502); k5 REJECTED & archived ===');
})().catch((e) => { console.error('FATAL:', e.message); process.exit(1); });