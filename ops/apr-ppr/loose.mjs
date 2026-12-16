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
// The manager has one task slot; 409 active_task just means "wait for it".
async function postRetry(route, fields) {
  const deadline = Date.now() + 120000;
  for (;;) {
    try { return await post(route, fields); }
    catch (e) {
      if (e.status !== 409 || !e.message.includes('active_task') || Date.now() >= deadline) throw e;
      await delay(1000);
    }
  }
}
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
const launch = name => postRetry('launch-elf', { path: `${root}/${name}` });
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
  // Upload every built title file as a nested rel under /data/homebrew:
  // upload-file mkdir -p's the rel parent (WFM mkdir is unreliable - 400 "No
  // error"/"Operation canceled" - and the 7zip extract helper is not running,
  // so zip+extract is out). The scan interval is 15 s plus a 10 s stability
  // wait, so boot after ~25 s.
  const srcRoot = path.join(dir, 'src');
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  const files = walk(srcRoot);
  for (const f of files) {
    const rel = id + '/' + path.relative(srcRoot, f).split(path.sep).join('/');
    const bytes = fs.statSync(f).size;
    const { task_id } = JSON.parse(await postRetry('upload/prepare', { path: '/data/homebrew', src: rel,
      total: String(bytes), count: 1, rels: rel, sizes: String(bytes), overwrite: 1 }));
    await request(mgr + 'upload-file', { method: 'POST', body: fs.createReadStream(f), duplex: 'half',
      signal: AbortSignal.timeout(bytes > 1e9 ? 540000 : 60000), headers: {
      'Content-Length': String(bytes), 'Content-Type': 'application/octet-stream',
      'X-WFM-Task-ID': String(task_id), 'X-WFM-Path': enc('/data/homebrew'),
      'X-WFM-Rel': rel, 'X-WFM-Size': String(bytes), 'X-WFM-Overwrite': '1' } });
    await post('upload/finish?task_id=' + enc(task_id), {});
    console.log('uploaded', rel, bytes);
  }
  // /api/list is shallow: walk the console tree to collect file sizes.
  const byPath = new Map();
  async function listDeep(p) {
    for (const e of await list(p)) {
      if (e.type === 'd') await listDeep(e.path);
      else byPath.set(e.path, e.size);
    }
  }
  await listDeep(folder);
  for (const f of files) {
    const rel = path.relative(srcRoot, f).split(path.sep).join('/');
    assert.equal(byPath.get(folder + '/' + rel), fs.statSync(f).size, `Size mismatch: ${rel}`);
  }
  await post('delete', { paths: `${folder}/probe.txt` }).catch(() => {});
  const eboot = sha(fs.readFileSync(path.join(srcRoot, 'eboot.bin')));
  const remote = Buffer.from(await (await fetch(`http://${host}:8888/fs?path=${enc(folder + '/eboot.bin')}`)).arrayBuffer());
  assert.equal(sha(remote), eboot);
  console.log('Folder deployed:', folder, files.length, 'files, eboot', eboot.slice(0, 16));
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
  const remoteElf = Buffer.from(await (await fetch(`http://${host}:8888/fs?path=${enc(root + '/' + name)}`)).arrayBuffer());
  assert.equal(sha(remoteElf), sha(fs.readFileSync(elf)));
  // Give the scan a stable window to register the (possibly replaced) folder.
  await delay(25000);
  // The engine report is keyed by the build run id baked into the eboot; the
  // thin cert used the same run id, so drop any stale report to keep the
  // verdict fresh.
  const run = fs.readFileSync(path.join(dir, 'run.txt'), 'utf8').trim();
  await post('delete', { paths: `${root}/apr-${run}-engine.txt` }).catch(() => {});
  console.log('Launch:', id, await launch(name));
  assert.ok(await waitFor(healthy, 240), 'Loose title did not become ready');
  const engine = await text(`${root}/apr-${run}-engine.txt`);
  console.log('Engine:', engine.trim().split('\n').at(-1));
  assert.match(engine, /init aborted - no file resolved \(active=false, pread path\)/);
  console.log('Loose ready:', id);
} else if (action === 'quit') {
  await post(`text/create?path=${enc(root)}&name=apr-quit`, {});
  assert.ok(await waitFor(async () => !(await healthy()), 60), 'Server still up');
  console.log('Loose stopped');
} else if (action === 'args') {
  // Patch --spec-draft-n-max in the built args and push to the folder
  // (the app re-reads apr-args.txt at every boot; no pkg involved).
  const n = Number(process.argv[5]);
  assert.ok(Number.isInteger(n) && n >= 1 && n <= 8, 'n-max must be 1..8');
  const args = fs.readFileSync(path.join(dir, 'src', 'apr-args.txt'), 'utf8');
  const patched = args.replace(/(--spec-draft-n-max\r?\n)\d+/, `$1${n}`);
  assert.match(patched, new RegExp(`--spec-draft-n-max\\r?\\n${n}\\b`), 'Patch failed');
  const bytes = Buffer.byteLength(patched);
  const rel = `${id}/apr-args.txt`;
  const { task_id } = JSON.parse(await postRetry('upload/prepare', { path: '/data/homebrew', src: rel,
    total: String(bytes), count: 1, rels: rel, sizes: String(bytes), overwrite: 1 }));
  await request(mgr + 'upload-file', { method: 'POST', body: patched, duplex: 'half', headers: {
    'Content-Length': String(bytes), 'Content-Type': 'application/octet-stream',
    'X-WFM-Task-ID': String(task_id), 'X-WFM-Path': enc('/data/homebrew'),
    'X-WFM-Rel': rel, 'X-WFM-Size': String(bytes), 'X-WFM-Overwrite': '1' } });
  await post('upload/finish?task_id=' + enc(task_id), {});
  assert.match(await text(`${folder}/apr-args.txt`), new RegExp(`--spec-draft-n-max\\r?\\n${n}\\b`));
  console.log('args pushed: --spec-draft-n-max', n, `(${bytes} B)`);
} else if (action === 'status') {
  const entries = await list(folder).catch(() => []);
  console.log('Folder:', entries.map(e => `${e.name} ${e.size ?? ''}`).join(', ') || 'ABSENT');
  console.log('Healthy:', await healthy());
} else {
  throw Error('Expected deploy, boot, quit or status');
}
