// node ops/apr-ppr/loose.mjs <build-dir> <title-id> deploy|boot|quit|status [--wait-idle]
// The fast iteration lane: a ShadowMount title folder in /data/homebrew/<id>
// (eboot + args + assets + sce_sys + libc.prx, ~80 MB) replaces the pkg title.
// ShadowMountPlus scans /data/homebrew every 15 s and registers the folder;
// the launcher is loose-status.sh's status-loose.elf (sceLncUtilLaunchApp).
// The model streams from the shared /data/PS5LM/models/ (APR errno 25 on raw
// /data: the pread path carries every rate, exactly like the thin pkg title).
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';

const [dir, id, action] = process.argv.slice(2);
const host = process.env.PS5_HOST || '192.168.1.44';
const mgr = `http://${host}:8888/api/`, api = `http://${host}:8081/`;
const root = '/data/PS5LM', folder = `/data/homebrew/${id}`;
assert.match(id, /^PPSA\d{5}$/);
const enc = encodeURIComponent;
const sha = data => createHash('sha256').update(data).digest('hex');
async function request(url, opts = {}) {
  const r = await fetch(url, { signal: AbortSignal.timeout(20000), ...opts });
  const body = await r.text();
  if (!r.ok) throw Object.assign(Error(`${url} ${r.status}: ${body.slice(0, 240)}`), { status: r.status });
  return body;
}
const post = (route, fields) => request(mgr + route, { method: 'POST', body: new URLSearchParams(fields) });
const get = async route => JSON.parse(await request(mgr + route));
async function list(p) {
  // The manager's single task slot is shared with uploads/extracts; retry reads.
  const deadline = Date.now() + 60000;
  for (;;) {
    try { return (await get('list?path=' + enc(p))).entries; }
    catch (e) {
      if (e.status !== 409 || !e.message.includes('active_task') || Date.now() >= deadline) throw e;
      await delay(1000);
    }
  }
}
const text = p => request(mgr + 'text?path=' + enc(p));
const launch = name => post('launch-elf', { path: `${root}/${name}` });
const healthy = async () => {
  try { return JSON.parse(await request(api + 'health')).status === 'ok'; } catch { return false; }
};
async function waitFor(predicate, seconds) {
  const end = Date.now() + seconds * 1000;
  do { if (await predicate()) return true; await delay(2000); } while (Date.now() < end);
  return false;
}
async function upload(name, data, bytes = data.length) {
  const size = String(bytes);
  const { task_id } = JSON.parse(await post('upload/prepare', { path: root, src: name, total: size,
    count: 1, rels: name, sizes: size, overwrite: 0 }));
  try {
    await request(mgr + 'upload-file', { method: 'POST', body: data, duplex: 'half',
      signal: AbortSignal.timeout(bytes > 1e9 ? 540000 : 60000), headers: {
      'Content-Length': size, 'Content-Type': 'application/octet-stream',
      'X-WFM-Task-ID': String(task_id), 'X-WFM-Path': enc(root), 'X-WFM-Rel': name,
      'X-WFM-Size': size, 'X-WFM-Overwrite': '1' } });
  } finally { await post('upload/finish?task_id=' + enc(task_id), {}); }
}

if (action === 'deploy') {
  // Zip the built title folder (eboot, apr-args, assets, sce_sys, sce_module),
  // upload it, and extract over the ShadowMount folder. The scan interval is
  // 15 s plus a 10 s stability wait, so boot after ~25 s.
  const zip = path.join(dir, 'loose-folder.zip');
  assert.ok(fs.existsSync(zip), `Build ${zip} first (Compress-Archive src/*)`);
  const bytes = fs.statSync(zip).size;
  console.log('Uploading folder zip:', bytes);
  await upload('loose-folder.zip', fs.createReadStream(zip, { highWaterMark: 1 << 20 }), bytes);
  assert.equal((await list(root)).find(e => e.name === 'loose-folder.zip')?.size, bytes);
  console.log(await post('extract', { paths: `${root}/loose-folder.zip`, destination: folder,
    separate: '0', overwrite: '1' }));
  assert.ok(await waitFor(async () => {
    const entries = await list(folder).catch(() => []);
    return entries.some(e => e.name === 'eboot.bin') && entries.some(e => e.name === 'apr-args.txt');
  }, 120), 'Folder extraction incomplete');
  const eboot = sha(fs.readFileSync(path.join(dir, 'src', 'eboot.bin')));
  assert.equal(sha(await (await fetch(`http://${host}:8888/fs?path=${enc(folder + '/eboot.bin')}`).then(r => r.arrayBuffer())).then(Buffer.from)), eboot);
  console.log('Folder deployed:', folder, 'eboot', eboot.slice(0, 16));
} else if (action === 'boot') {
  const elf = path.join(dir, 'status-loose.elf');
  assert.ok(fs.existsSync(elf), 'Build loose-status.sh first');
  // Stop whatever server holds the port; clear a stale quit signal first.
  if ((await list(root)).some(e => e.name === 'apr-quit')) await post('delete', { paths: `${root}/apr-quit` });
  if (await healthy()) {
    await post(`text/create?path=${enc(root)}&name=apr-quit`, {});
    assert.ok(await waitFor(async () => !(await healthy()), 90), 'Previous server still up');
    await delay(3000);
    if ((await list(root)).some(e => e.name === 'apr-quit')) await post('delete', { paths: `${root}/apr-quit` });
  }
  const bytes = fs.statSync(elf).size;
  const name = `apr-loose-${id}.elf`;
  console.log('Uploading launcher:', bytes);
  await upload(name, fs.createReadStream(elf), bytes);
  assert.equal(sha(await (await fetch(`http://${host}:8888/fs?path=${enc(root + '/' + name)}`).then(r => r.arrayBuffer())).then(Buffer.from)), sha(fs.readFileSync(elf)));
  // Give the scan a stable window to register the (possibly replaced) folder.
  await delay(25000);
  console.log('Launch:', id, await launch(name));
  assert.ok(await waitFor(healthy, 240), 'Loose title did not become ready');
  // The engine report is keyed by the build run id baked into the eboot.
  const run = fs.readFileSync(path.join(dir, 'run.txt'), 'utf8').trim();
  const engine = await text(`${root}/apr-${run}-engine.txt`);
  console.log('Engine:', engine.trim().split('\n').at(-1));
  assert.match(engine, /init aborted - no file resolved \(active=false, pread path\)/);
  console.log('Loose ready:', id);
} else if (action === 'quit') {
  await post(`text/create?path=${enc(root)}&name=apr-quit`, {});
  assert.ok(await waitFor(async () => !(await healthy()), 60), 'Server still up');
  console.log('Loose stopped');
} else if (action === 'status') {
  const entries = await list(folder).catch(() => []);
  console.log('Folder:', entries.map(e => `${e.name} ${e.size ?? ''}`).join(', ') || 'ABSENT');
  console.log('Healthy:', await healthy());
} else {
  throw Error('Expected deploy, boot, quit or status');
}
