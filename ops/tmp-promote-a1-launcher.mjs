// tmp-promote-a1-launcher.mjs - swap /data/PS5LM/launch-apr-production.elf
// to the A1 (PPSA99593) launcher bytes, then verify the remote hash.
// Usage: node ops/tmp-promote-a1-launcher.mjs <build-dir> <expected-sha256>
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const host = process.env.PS5_HOST || '192.168.1.44';
const mgr = `http://${host}:8888/api/`, root = '/data/PS5LM';
const [dir, want] = process.argv.slice(2);
if (!dir || !want) throw Error('usage: tmp-promote-a1-launcher.mjs <build-dir> <sha256>');
const name = 'launch-apr-production.elf';
const bytes = fs.readFileSync(path.join(dir, 'status.elf'));
const sha = createHash('sha256').update(bytes).digest('hex');
if (sha !== want) throw Error(`local launcher sha ${sha} != expected ${want}`);
console.log('local launcher', bytes.length, 'bytes', sha);

const post = async (route, fields) => {
  const r = await fetch(mgr + route, { method: 'POST', body: new URLSearchParams(fields),
    signal: AbortSignal.timeout(20000) });
  const body = await r.text();
  if (!r.ok) throw Error(`${route} ${r.status}: ${body.slice(0, 200)}`);
  return body;
};
const { task_id } = JSON.parse(await post('upload/prepare', { path: root, src: name,
  total: String(bytes.length), count: 1, rels: name, sizes: String(bytes.length), overwrite: 1 }));
console.log('upload task', task_id);
const r = await fetch(mgr + 'upload-file', { method: 'POST', body: bytes, duplex: 'half',
  signal: AbortSignal.timeout(120000), headers: {
    'Content-Length': String(bytes.length), 'Content-Type': 'application/octet-stream',
    'X-WFM-Task-ID': String(task_id), 'X-WFM-Path': encodeURIComponent(root),
    'X-WFM-Rel': name, 'X-WFM-Size': String(bytes.length), 'X-WFM-Overwrite': '1' } });
const body = await r.text();
if (!r.ok) throw Error(`upload-file ${r.status}: ${body.slice(0, 200)}`);
console.log('upload finished:', await post('upload/finish?task_id=' + encodeURIComponent(task_id), {}));
const list = JSON.parse(await (await fetch(mgr + 'list?path=' + encodeURIComponent(root),
  { signal: AbortSignal.timeout(20000) })).text());
const entry = list.entries.find(e => e.name === name);
if (!entry || entry.size !== bytes.length) throw Error('launcher size mismatch: ' + JSON.stringify(entry));
const hash = createHash('sha256');
const stream = await (await fetch(`http://${host}:8888/fs?path=${encodeURIComponent(root + '/' + name)}`,
  { signal: AbortSignal.timeout(60000) })).body;
for await (const chunk of stream) hash.update(chunk);
const remote = hash.digest('hex');
console.log('remote launcher', entry.size, 'bytes', remote);
if (remote !== want) throw Error(`remote sha ${remote} != ${want}`);
console.log('LAUNCHER_SWAPPED', name, want);
