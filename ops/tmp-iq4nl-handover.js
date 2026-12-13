// tmp-iq4nl-handover.js -- fastest path to IQ4NL serving: poll for the
// installed image, then verify -> switch -> minimal sanity in one chain.
import { execFileSync } from 'node:child_process';
const host = '192.168.1.44';
const enc = encodeURIComponent;
const WANT = 33131397120;

const size = async () => {
  try {
    const r = await fetch(`http://${host}:8888/api/list?path=${enc('/user/app/PPSA99584')}`);
    const l = await r.json();
    return l.entries?.find(e => e.name === 'app.pkg')?.size ?? 0;
  } catch { return 0; }
};

const deadline = Date.now() + 720000;
let s = await size();
while (s !== WANT && Date.now() < deadline) {
  await new Promise(r => setTimeout(r, 10000));
  s = await size();
}
console.log('installed image size:', s, s === WANT ? '(READY)' : '(TIMEOUT)');
if (s !== WANT) process.exit(1);

const run = (args) => execFileSync(process.execPath, args, { encoding: 'utf8', cwd: 'D:/AIProjects/PS5LM' });
console.log('--- verify ---');
console.log(run(['ops/apr-ppr/console.mjs', 'apr-model-05', 'verify', '--metadata-only']).trim());
console.log('--- switch ---');
console.log(run(['ops/apr-ppr/prod.mjs', 'iq4nl']).trim());
console.log('--- sanity ---');
const engine = await (await fetch(`http://${host}:8888/api/text?path=${enc('/data/PS5LM/apr-1e6aeb1f0396f353-engine.txt')}`)).text();
console.log(engine.split('\n').find(l => l.startsWith('VERDICT:')));
const log = await (await fetch(`http://${host}:8888/fs?path=${enc('/data/PS5LM/apr-app.log')}`)).text();
console.log(log.split('\n').findLast(l => l.includes('memory when ready:'))?.trim());
const t0 = Date.now();
const resp = await fetch(`http://${host}:8081/v1/chat/completions`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ model: 'x', messages: [{ role: 'user', content: 'What is 17 * 23? Reply with just the number.' }], max_tokens: 16, temperature: 0 }),
  signal: AbortSignal.timeout(60000),
});
const j = await resp.json();
console.log('arithmetic:', JSON.stringify(j.choices?.[0]?.message?.content), 'in', Date.now() - t0, 'ms');
console.log('HANDOVER_DONE');
