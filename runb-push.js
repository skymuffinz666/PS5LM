// Run-B: swap prod args to the --sys-cache-dir variant, restart the app, poll health.
// Usage: node runb-push.js            (push Run-B args + restart)
//        node runb-push.js --revert   (push prod args back + restart)
const fs = require('fs');
const MGR = 'http://192.168.1.44:8888';
const LLM = 'http://192.168.1.44:8081';
const P_ARGS = '/data/PS5LM/app-args.txt';
const enc = encodeURIComponent;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

async function jfetch(url, opts, timeoutMs = 20000) {
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(timeoutMs) });
  return res.text();
}
async function mgrGetText(p) {
  const res = await fetch(`${MGR}/api/text?path=${enc(p)}`, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`text get: HTTP ${res.status}`);
  return { content: await res.text(), version: res.headers.get('x-text-version') };
}
async function mgrSaveText(p, content, version) {
  const q = version ? `&version=${enc(version)}` : '';
  const t = await jfetch(`${MGR}/api/text/save?path=${enc(p)}${q}`, {
    method: 'POST', headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body: content,
  });
  const j = JSON.parse(t);
  if (!j.ok) throw new Error(`text save: ${t.slice(0, 150)}`);
}

(async () => {
  const revert = process.argv.includes('--revert');
  const restartOnly = process.argv.includes('--restart-only');
  const fileArg = process.argv.find((a) => a.startsWith('--file='));
  const target = fileArg
    ? fs.readFileSync(fileArg.slice(7), 'utf8')
    : revert
      ? fs.readFileSync('qwen4-app-args.ub256.txt', 'utf8')
      : fs.readFileSync('qwen4-app-args.ub256-syscache.txt', 'utf8');

  if (restartOnly) {
    log('restart-only: not touching args');
    await jfetch(`${MGR}/api/text/create?path=${enc('/data/PS5LM')}&name=quit`, { method: 'POST' });
    let down = false;
    for (let i = 0; i < 30; i++) {
      try { await fetch(`${LLM}/health`, { signal: AbortSignal.timeout(3000) }); }
      catch { down = true; break; }
      await sleep(2000);
    }
    log('server down:', down);
    await sleep(3000);
    try { await jfetch(`${MGR}/api/delete?path=${enc('/data/PS5LM/quit')}`, { method: 'POST' }); } catch { /* ignore */ }
    const t0 = Date.now();
    await jfetch(`${MGR}/api/launch-elf`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'path=%2Fdata%2FPS5LM%2Flaunch-PPSA99575.elf' }, 30000);
    log('launch-elf posted; polling health...');
    let up = false;
    for (let i = 0; i < 90; i++) {
      await sleep(3000);
      try { const r = await fetch(`${LLM}/health`, { signal: AbortSignal.timeout(4000) }); if (r.ok) { up = true; break; } } catch { /* loading */ }
    }
    log('health:', up ? `UP after ${((Date.now() - t0) / 1000).toFixed(0)}s` : 'STILL DOWN after 270s — CHECK/ROLLBACK');
    process.exit(up ? 0 : 2);
  }

  const cur = await mgrGetText(P_ARGS);
  log('current args version:', cur.version);
  // Preserve the existing header line (if any) so the version comment survives.
  const header = cur.content.split('\n').find((l) => l.startsWith('#')) || '';
  const body = target.trimEnd();
  const content = (header ? header + '\n' : '') + body + '\n';
  await mgrSaveText(P_ARGS, content, cur.version);
  log('args swapped to', fileArg ? `FILE ${fileArg.slice(7)}` : revert ? 'PROD (rollback)' : 'RUN-B (--sys-cache-dir)');
  log('content preview:', content.split('\n').slice(0, 2).join(' | '), '...',
    content.includes('--sys-cache-dir') ? '[has --sys-cache-dir]' : '[no --sys-cache-dir]');

  // Quit the app gracefully, then relaunch.
  await jfetch(`${MGR}/api/text/create?path=${enc('/data/PS5LM')}&name=quit`, { method: 'POST' });
  log('quit file created; waiting for :8081 down...');
  let down = false;
  for (let i = 0; i < 60; i++) {
    try { await fetch(`${LLM}/health`, { signal: AbortSignal.timeout(3000) }); }
    catch { down = true; break; }
    await sleep(2000);
  }
  log('server down:', down);
  await sleep(3000);
  // Clear any stale quit file: if the app was already down (crash), the quit file
  // we just created was never consumed and would kill the next launch instantly.
  try { await jfetch(`${MGR}/api/delete?path=${enc('/data/PS5LM/quit')}`, { method: 'POST' }); } catch { /* ignore */ }
  const t0 = Date.now();
  await jfetch(`${MGR}/api/launch-elf`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'path=%2Fdata%2FPS5LM%2Flaunch-PPSA99575.elf' }, 30000);
  log('launch-elf posted; polling health...');
  let up = false;
  for (let i = 0; i < 90; i++) {
    await sleep(3000);
    try {
      const r = await fetch(`${LLM}/health`, { signal: AbortSignal.timeout(4000) });
      if (r.ok) { up = true; break; }
    } catch { /* still loading */ }
  }
  log('health:', up ? `UP after ${((Date.now() - t0) / 1000).toFixed(0)}s` : 'STILL DOWN after 270s — CHECK/ROLLBACK');
  process.exit(up ? 0 : 2);
})().catch((e) => { log('FATAL:', e.message); process.exit(1); });
