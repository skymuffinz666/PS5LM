// Copy the two exact production shards locally, resumable at 64 MiB boundaries.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

const out = process.argv[2];
const host = process.env.PS5_HOST || '192.168.1.44';
const base = `http://${host}:8888`;
const dir = path.join(out, 'src', 'models');
fs.mkdirSync(dir, { recursive: true });
const manifest = [];
const step = 64 * 1024 * 1024;
const t0 = Date.now();
for (const [index, size] of [11876524128, 11520258240].entries()) {
  const file = `Qwen4-35B-A3B-UD-IQ2_XXS-0000${index + 1}-of-00002.gguf`;
  const source = `/data/PS5LM/models/${file}`;
  const target = path.join(dir, file);
  const part = target + '.part';
  if (!fs.existsSync(target)) {
    const offset = fs.existsSync(part) ? fs.statSync(part).size : 0;
    assert.ok(offset <= size && (offset === size || offset % step === 0));
    const fd = fs.openSync(part, 'a');
    try {
      for (let start = offset; start < size; start += step) {
        const end = Math.min(size, start + step) - 1;
        let data;
        for (let attempt = 0; attempt < 3; ++attempt) {
          try {
            const r = await fetch(`${base}/fs?path=${encodeURIComponent(source)}`, {
              headers: { Range: `bytes=${start}-${end}` }, signal: AbortSignal.timeout(20000) });
            assert.equal(r.status, 206);
            assert.equal(r.headers.get('content-range'), `bytes ${start}-${end}/${size}`);
            data = Buffer.from(await r.arrayBuffer());
            assert.equal(data.length, end - start + 1);
            break;
          } catch (e) {
            if (attempt === 2) throw e;
            await delay(1000);
          }
        }
        if (!start) assert.equal(data.toString('ascii', 0, 4), 'GGUF');
        assert.equal(fs.writeSync(fd, data), data.length);
        if (start % (2 ** 31) === 0) console.log(file, start, Date.now() - t0);
      }
    } finally { fs.closeSync(fd); }
    fs.renameSync(part, target);
  }
  assert.equal(fs.statSync(target).size, size);
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(target, { highWaterMark: 4 << 20 })) hash.update(chunk);
  manifest.push({ file, size, sha256: hash.digest('hex') });
}
fs.writeFileSync(path.join(out, 'shards.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
console.log(manifest, 'elapsed ms', Date.now() - t0);
