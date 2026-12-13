// tmp-iq2-repin.mjs - after an arm title is installed, pin its run id,
// launcher (status.elf) sha256 and installed size into prod.mjs so activate()
// and gate-iq2-spec.js can launch and check it. Idempotent per key.
// Usage: node ops/tmp-iq2-repin.mjs <build-dir> <mtp2|mtp1|dflash2>
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const [dir, key] = process.argv.slice(2);
const ids = { mtp2: 'PPSA99587', mtp1: 'PPSA99588', dflash2: 'PPSA99589' };
assert.ok(dir && ids[key], 'usage: tmp-iq2-repin.mjs <build-dir> <mtp2|mtp1|dflash2>');

const run = fs.readFileSync(path.join(dir, 'run.txt')).toString().trim();
assert.match(run, /^[a-f0-9]{16}$/, 'build dir run.txt');
const elf = createHash('sha256').update(fs.readFileSync(path.join(dir, 'status.elf'))).digest('hex');
const verified = JSON.parse(fs.readFileSync(path.join(dir, 'verified.json')));
assert.equal(verified.run, run);
assert.match(verified.installedSha256, /^[a-f0-9]{64}$/);
const installed = verified.installedBytes;

const file = 'ops/apr-ppr/prod.mjs';
let text = fs.readFileSync(file, 'utf8');
function pin(mapName, keyVar, value) {
  const start = text.indexOf(mapName + ' = {');
  assert.ok(start >= 0, `map ${mapName} not found`);
  const end = text.indexOf('};', start);
  assert.ok(end > start);
  let block = text.slice(start, end + 2);
  const re = new RegExp(`\\[${keyVar}\\]:\\s*('[^']*'|[\\d.]+),?`);
  const entry = `[${keyVar}]: ${value}`;
  if (re.test(block)) block = block.replace(re, entry);
  else block = block.replace(/};\s*$/, `,\n  ${entry} };`);
  text = text.slice(0, start) + block + text.slice(end + 2);
}
pin('aprRuns', key, `'${run}'`);
pin('launcherHashes', key, `'${elf}'`);
pin('installedSizes', key, String(installed));
fs.writeFileSync(file, text);
for (const line of text.split('\n'))
  if (line.includes(`[${key}]`)) console.log(line.trim());
console.log(`REPINED ${ids[key]} run=${run} installed=${installed}`);
