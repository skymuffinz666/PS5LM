// tmp-iq2-shard-stage.js - verify the re-acquired IQ2_XXS shards against the
// pinned-revision LFS oids, then hardlink them into each arm build dir's
// src/models/ and write shards.json per build dir (Pack.cs input).
// Run from the repo root AFTER model-build.sh has created the build dirs.
// Usage: node ops/tmp-iq2-shard-stage.js [build-dir ...]
// Defaults to fresh ops/mtp-abc/build-iq2-b2, -c2, -d2 directories.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const S1 = '471d06abd0faea21d9930204739de15d023ddda265b83940dc44ef61e2ddac38';
const S2 = '419b93856e79a6f2338160d98d3b6b75042c57786af92c3010405b7b808dc4b4';
const SIZE1 = 11876524128, SIZE2 = 11520258240;
const NAME1 = 'Qwen4-35B-A3B-UD-IQ2_XXS-00001-of-00002.gguf';
const NAME2 = 'Qwen4-35B-A3B-UD-IQ2_XXS-00002-of-00002.gguf';
const STAGE = 'models';
const EXPECT = [[path.join(STAGE, NAME1), S1, SIZE1], [path.join(STAGE, NAME2), S2, SIZE2]];

async function hash(p) {
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(p, { highWaterMark: 4 << 20 })) hash.update(chunk);
  return hash.digest('hex');
}

for (const [p, want, size] of EXPECT) {
  const st = fs.statSync(p);
  if (st.size !== size) throw Error(`${p}: size ${st.size} != ${size} (download incomplete?)`);
  const got = await hash(p);
  console.log(p, got === want ? 'OK' : `MISMATCH got ${got}`);
  if (got !== want) { console.log('Aborting; fix the downloads first.'); process.exit(1); }
}

let dirs = process.argv.slice(2);
if (!dirs.length)
  dirs = ['ops/mtp-abc/build-iq2-b2', 'ops/mtp-abc/build-iq2-c2', 'ops/mtp-abc/build-iq2-d2']
    .filter(d => fs.existsSync(path.join(d, 'run.txt')) && !fs.existsSync(path.join(d, 'shards.json')));
if (!dirs.length) { console.log('No new build dirs; run model-build.sh first.'); process.exit(1); }

for (const dir of dirs) {
  if (fs.existsSync(path.join(dir, 'shards.json'))) throw Error(`Already staged: ${dir}`);
  const models = path.join(dir, 'src', 'models');
  fs.mkdirSync(models, { recursive: true });
  for (const [src] of EXPECT) {
    const dst = path.join(models, path.basename(src));
    if (!fs.existsSync(dst)) fs.linkSync(path.resolve(src), dst);
  }
  const manifest = [];
  for (const [src, want, size] of EXPECT) {
    const p = path.join(models, path.basename(src));
    const got = await hash(p);
    if (got !== want) throw Error(`${p}: hardlink digest ${got} != ${want}`);
    manifest.push({ file: path.basename(src), size: fs.statSync(p).size, sha256: got });
  }
  fs.writeFileSync(path.join(dir, 'shards.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
  console.log(dir, manifest.map(m => `${m.file} ${m.size} ${m.sha256.slice(0, 8)}`).join(' | '));
}
console.log('IQ2_SHARDS_STAGED');
