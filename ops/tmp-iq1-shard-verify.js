// tmp-iq1-shard-verify.js - verify the IQ1_S/IQ1_M downloads against the
// publisher's LFS oids, move them into src/models/, hardlink the shared
// shard 2 (419b9385) into apr-model-07 and re-verify, write shards.json.
// Run from the repo root. Exit non-zero on any mismatch before shards.json.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const S2 = '419b93856e79a6f2338160d98d3b6b75042c57786af92c3010405b7b808dc4b4';
const EXPECT = {
  'apr-model-06/src/Qwen4-35B-A3B-UD-IQ1_S-00001-of-00002.gguf':
    'a399211a4d6a78f8e08c3d59be913396cda735336e53cc5d9b3dc0c17f46947d',
  'apr-model-06/src/Qwen4-35B-A3B-UD-IQ1_S-00002-of-00002.gguf': S2,
  'apr-model-07/src/Qwen4-35B-A3B-UD-IQ1_M-00001-of-00002.gguf':
    '36652a00ae0194bce67ecb5010a5821ba5ffb701e8e451ceae30bbd4d01d37cc',
};
const SIZE = {
  'Qwen4-35B-A3B-UD-IQ1_S-00001-of-00002.gguf': 9752076384,
  'Qwen4-35B-A3B-UD-IQ1_S-00002-of-00002.gguf': 11520258240,
  'Qwen4-35B-A3B-UD-IQ1_M-00001-of-00002.gguf': 10825818208,
  'Qwen4-35B-A3B-UD-IQ1_M-00002-of-00002.gguf': 11520258240,
};

async function hash(p) {
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(p, { highWaterMark: 4 << 20 })) hash.update(chunk);
  return hash.digest('hex');
}

const found = {};
for (const [p, want] of Object.entries(EXPECT)) {
  const size = fs.statSync(p).size;
  const got = await hash(p);
  console.log(p, size, got === want ? 'OK' : `MISMATCH got ${got}`);
  if (got !== want) process.exitCode = 1;
  found[p] = got === want;
}
if (process.exitCode) { console.log('Aborting before move; fix the downloads first.'); process.exit(1); }

for (const dir of ['apr-model-06', 'apr-model-07'])
  fs.mkdirSync(path.join(dir, 'src', 'models'), { recursive: true });
for (const p of Object.keys(EXPECT))
  fs.renameSync(p, path.join(path.dirname(p), 'models', path.basename(p)));
const link = 'apr-model-07/src/models/Qwen4-35B-A3B-UD-IQ1_M-00002-of-00002.gguf';
fs.linkSync('apr-model-06/src/models/Qwen4-35B-A3B-UD-IQ1_S-00002-of-00002.gguf', link);
const linkHash = await hash(link);
console.log(link, 'hardlink digest', linkHash === S2 ? 'OK' : `MISMATCH got ${linkHash}`);
if (linkHash !== S2) process.exit(1);

for (const [dir, prefix] of [['apr-model-06', 'Qwen4-35B-A3B-UD-IQ1_S'],
  ['apr-model-07', 'Qwen4-35B-A3B-UD-IQ1_M']]) {
  const manifest = [];
  for (const part of [1, 2]) {
    const file = `${prefix}-0000${part}-of-00002.gguf`;
    const p = path.join(dir, 'src', 'models', file);
    const size = fs.statSync(p).size;
    if (size !== SIZE[file]) throw Error(`size ${size} != ${SIZE[file]} for ${file}`);
    manifest.push({ file, size, sha256: await hash(p) });
  }
  fs.writeFileSync(path.join(dir, 'shards.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
  console.log(dir, manifest.map(m => `${m.file} ${m.size} ${m.sha256.slice(0, 8)}`).join(' | '));
}
console.log('IQ1_SHARDS_DONE');
