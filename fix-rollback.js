'use strict';
// One-shot: create + save + verify the golden-rollback copy on the console.
// The manager rejects text/save on nonexistent paths -> must text/create first.
const fs = require('fs');
const MGR = 'http://192.168.1.44:8888';
const DIR = 'D:/AIProjects/PS5LM';
const golden = fs.readFileSync(DIR + '/qwen4-app-args.txt', 'utf8');
const norm = (x) => x.replace(/\r\n/g, '\n');
const enc = encodeURIComponent;
const RB = '/data/PS5LM/app-args.golden-rollback.txt';

(async () => {
  const c = await fetch(`${MGR}/api/text/create?path=${enc('/data/PS5LM')}&name=app-args.golden-rollback.txt`, { method: 'POST' });
  console.log('create:', c.status, (await c.text()).slice(0, 140));
  let version = null;
  try {
    const g = await fetch(`${MGR}/api/text?path=${enc(RB)}`);
    version = g.headers.get('x-text-version');
    console.log('get-after-create:', g.status, 'version:', version);
  } catch (e) { console.log('get failed:', e.message); }
  const q = version ? `&version=${enc(version)}` : '';
  const s = await fetch(`${MGR}/api/text/save?path=${enc(RB)}${q}`, {
    method: 'POST', headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body: golden,
  });
  console.log('save:', s.status, (await s.text()).slice(0, 140));
  const b = await fetch(`${MGR}/api/text?path=${enc(RB)}`);
  const back = await b.text();
  const match = norm(back) === norm(golden);
  console.log('readback match:', match, '| bytes:', back.length);
  if (!match) process.exit(1);
  console.log('ROLLBACK COPY OK on console');
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
