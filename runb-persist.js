// Run-B persistence test: restart the app, verify the disk cache restored the
// prefix, then run bench-159 mode b (B only) and report TTFT.
// Expect: boot log shows "system cache: >=1 prefix state(s)"; mode-b TTFT fast
// (<2 s) instead of ~35 s full re-prefill.
const { execSync } = require('child_process');
const MGR = 'http://192.168.1.44:8888';
const LLM = 'http://192.168.1.44:8081';
const enc = encodeURIComponent;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sh = (cmd) => execSync(cmd, { encoding: 'utf8', timeout: 30000, shell: 'bash' }).trim();

async function jfetch(url, opts, timeoutMs = 20000) {
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(timeoutMs) });
  return res.text();
}

(async () => {
  // 1. Graceful restart.
  await jfetch(`${MGR}/api/text/create?path=${enc('/data/PS5LM')}&name=quit`, { method: 'POST' });
  log('quit created; waiting for down...');
  for (let i = 0; i < 60; i++) {
    try { await fetch(`${LLM}/health`, { signal: AbortSignal.timeout(3000) }); }
    catch { break; }
    await sleep(2000);
  }
  await sleep(3000);
  const r = await jfetch(`${MGR}/api/launch-elf`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'path=%2Fdata%2FPS5LM%2Flaunch-PPSA99575.elf',
  }, 30000);
  log('launch-elf:', r.slice(0, 80));
  const t0 = Date.now();
  let up = false;
  for (let i = 0; i < 90; i++) {
    await sleep(3000);
    try {
      const h = await fetch(`${LLM}/health`, { signal: AbortSignal.timeout(4000) });
      if (h.ok) { up = true; break; }
    } catch { /* loading */ }
  }
  if (!up) { log('FAILED: server not up after restart'); process.exit(2); }
  log(`server UP after ${((Date.now() - t0) / 1000).toFixed(0)}s`);

  // 2. Boot log: how many prefix states did the disk cache restore?
  await sleep(3000);
  const applog = await jfetch(`${MGR}/api/text?path=${enc('/data/PS5LM/app.log')}`);
  const m = applog.match(/system cache: (\d+) prefix state\(s\) in (\S+) for fp ([0-9a-f]+)/i);
  if (m) log(`DISK CACHE RESTORED: ${m[1]} prefix state(s) in ${m[2]} (fp ${m[3]})`);
  else log('WARN: no "system cache" line in boot log — checking tail:\n' + applog.slice(-400));

  // 3. bench-159 mode b (B only): TTFT on a "new" conversation sharing the prefix.
  log('running bench-159 mode b (persistence probe)...');
  const out = sh('node bench-159.js r159-runb-persist b 2>&1 | tail -20');
  console.log(out);
  process.exit(0);
})().catch((e) => { log('FATAL:', e.message); process.exit(1); });
