// tmp-iq1-teardown.mjs - delete both IQ1 titles and their remaining data.
// Console side only; the PC-side build dirs are removed separately.
// Usage: node ops/tmp-iq1-teardown.mjs [--dry]
// Deletes (sequentially; the manager has a single task slot):
//   /data/PS5LM staged IQ1 artifacts (2 pkgs, 2 elves, 4 receipts)
//   /user/app/PPSA99585{,6}/* then the directories
//   /user/appmeta/PPSA99585{,6}/* then the directories
// Verifies with fresh listings and reports /data free before and after.
import { setTimeout as delay } from 'node:timers/promises';

const host = process.env.PS5_HOST || '192.168.1.44';
const mgr = `http://${host}:8888/api/`;
const enc = encodeURIComponent;
const dry = process.argv.includes('--dry');

async function request(url, opts = {}) {
  const r = await fetch(url, { signal: AbortSignal.timeout(20000), ...opts });
  const body = await r.text();
  if (!r.ok) throw Object.assign(Error(`${url} ${r.status}: ${body.slice(0, 200)}`), { status: r.status });
  return body;
}
const post = (route, fields) => request(mgr + route, { method: 'POST', body: new URLSearchParams(fields) });
const get = async route => JSON.parse(await request(mgr + route));

const space = async () => {
  const s = await get('space');
  return +(s.spaces.find(e => e.path === '/data').free / 2 ** 30).toFixed(1);
};
const list = async p => (await get('list?path=' + enc(p))).entries.map(e => e.name);

const RUNS = ['013564f4499793b6', '9dfee4de60c9230b']; // iq1s, iq1m
const staged = [];
for (const run of RUNS) {
  for (const suffix of ['.pkg', '.elf', '-launch.txt', '-engine.txt']) staged.push(`/data/PS5LM/apr-${run}${suffix}`);
}
const titles = ['PPSA99585', 'PPSA99586'];
const targets = [...staged];
for (const t of titles) {
  for (const f of ['app.pkg', 'app.pbm', 'app.pbm.backup', 'app.json', 'app.xml', 'app.crc']) targets.push(`/user/app/${t}/${f}`);
  for (const f of ['icon0.png', 'icon0.dds', 'param.json', 'playgo-scenario.json']) targets.push(`/user/appmeta/${t}/${f}`);
}
// directories last (delete is non-recursive)
for (const t of titles) { targets.push(`/user/appmeta/${t}`); targets.push(`/user/app/${t}`); }

console.log('free /data GiB before:', await space());
let done = 0, missing = 0;
for (const p of targets) {
  if (dry) { console.log('DRY', p); continue; }
  // the manager has a single task slot; back off through 409s (a previous
  // launch/install task may still be finishing) instead of failing
  for (let attempt = 0; ; ++attempt) {
    try {
      await post('delete', { paths: p });
      done++;
      break;
    } catch (e) {
      if (e.status === 409 && attempt < 60) { await delay(5000); continue; }
      // a missing file is not a failure; anything else aborts
      if (/404|not found|no such/i.test(e.message)) { missing++; console.log('absent:', p); break; }
      throw e;
    }
  }
  await delay(250);
}
if (dry) { console.log('targets:', targets.length); process.exit(0); }

// verify
for (const t of titles) {
  for (const d of ['/user/app', '/user/appmeta']) {
    const names = await list(d);
    console.log(names.includes(t) ? `STILL PRESENT ${d}/${t}` : `gone ${d}/${t}`);
  }
}
const leftover = (await list('/data/PS5LM')).filter(n => RUNS.some(r => n.includes(r)));
console.log('staged leftovers:', leftover.length ? leftover.join(', ') : 'none');
console.log(`deleted ${done}, absent ${missing}; free /data GiB after:`, await space());
