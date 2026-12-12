'use strict';
// Parse the GGUF header (tensor info section) of both model shards and answer:
// does each layer's expert tensors live in ONE shard, or do they span both?
const fs = require('fs');

// GGUF scalar sizes by type id (v3)
const SCALAR_SIZE = { 0:1, 1:1, 2:2, 3:2, 4:4, 5:4, 6:4, 7:1, 10:8, 11:8, 12:8 };
// element sizes for tensor dtype ids (approximate; only used for rough size reports)
function parseHeader(path, maxBytes) {
  const fd = fs.openSync(path, 'r');
  const head = Buffer.alloc(Math.min(maxBytes, fs.fstatSync(fd).size));
  fs.readSync(fd, head, 0, head.length, 0);
  fs.closeSync(fd);
  let off = 0;
  const u32 = () => { const v = head.readUInt32LE(off); off += 4; return v; };
  const u64 = () => { const v = Number(head.readBigUInt64LE(off)); off += 8; return v; };
  const i64 = () => { const v = Number(head.readBigInt64LE(off)); off += 8; return v; };
  const str = () => { const n = u64(); const s = head.toString('utf8', off, off + n); off += n; return s; };
  const magic = head.toString('utf8', 0, 4); off = 4;
  if (magic !== 'GGUF') throw new Error(`${path}: bad magic ${magic}`);
  const version = u32();
  const nTensors = u64();
  const nKV = u64();
  // skip metadata KV pairs
  for (let i = 0; i < nKV; i++) {
    str();               // key
    const type = u32();
    if (type === 8) { str(); }                       // string
    else if (type === 9) {                           // array
      const et = u32(); const n = u64();
      if (et === 8) { for (let k = 0; k < n; k++) str(); }
      else if (et === 9) { throw new Error('nested arrays unsupported'); }
      else { off += n * (SCALAR_SIZE[et] || 0); }
    } else { off += SCALAR_SIZE[type] || 0; }
  }
  // tensor info section
  const tensors = [];
  for (let i = 0; i < nTensors; i++) {
    const name = str();
    const nDims = u32();
    const dims = [];
    for (let d = 0; d < nDims; d++) dims.push(u64());
    const type = u32();
    const offset = u64();
    tensors.push({ i, name, dims, type, offset });
  }
  return { version, nTensors, nKV, tensors, headerEnd: off };
}

function report(path, label) {
  const h = parseHeader(path, 16 * 1024 * 1024);
  console.log(`\n=== ${label}: ${path.split('/').pop()} ===`);
  console.log(`gguf v${h.version}, tensors=${h.nTensors}, kv=${h.nKV}, header ends @${h.headerEnd}`);
  // sizes via offset deltas (last tensor: unknown end)
  for (let i = 0; i < h.tensors.length; i++) {
    const t = h.tensors[i];
    const size = i + 1 < h.tensors.length ? h.tensors[i + 1].offset - t.offset : null;
    t.size = size;
  }
  // group by blk.N
  const byBlk = new Map();
  for (const t of h.tensors) {
    const m = t.name.match(/^blk\.(\d+)\./);
    const key = m ? `blk.${m[1]}` : '(non-blk)';
    if (!byBlk.has(key)) byBlk.set(key, []);
    byBlk.get(key).push(t);
  }
  for (const [blk, ts] of byBlk) {
    const descs = ts.map((t) => `${t.name.replace(blk + '.', '')}[${t.dims.join('x')}]${t.size != null ? '@+' + (t.size / 1024 / 1024).toFixed(1) + 'MiB' : ''}`);
    console.log(`${blk}: ${ts.length} tensors: ${descs.join(' | ')}`);
  }
  // print the tail tensors (boundary candidates) with offsets
  console.log('--- last 6 tensors of this shard ---');
  for (const t of h.tensors.slice(-6)) {
    console.log(`  #${t.i} ${t.name} dims=[${t.dims.join(',')}] type=${t.type} offset=${(t.offset / 1024 / 1024).toFixed(1)}MiB size=${t.size != null ? (t.size / 1024 / 1024).toFixed(1) + 'MiB' : '?'}`);
  }
  return h;
}

const h1 = report('D:/AIProjects/PS5LM/models/Qwen4-35B-A3B-UD-IQ2_XXS-00001-of-00002.gguf', 'SHARD 1');
const h2 = report('D:/AIProjects/PS5LM/models/Qwen4-35B-A3B-UD-IQ2_XXS-00002-of-00002.gguf', 'SHARD 2');

// cross-shard layer analysis: for each blk present in either shard, list membership
const blkShard = new Map();
for (const t of h1.tensors) { const m = t.name.match(/^blk\.(\d+)\./); if (m) { const k = +m[1]; if (!blkShard.has(k)) blkShard.set(k, new Set()); blkShard.get(k).add(1); } }
for (const t of h2.tensors) { const m = t.name.match(/^blk\.(\d+)\./); if (m) { const k = +m[1]; if (!blkShard.has(k)) blkShard.set(k, new Set()); blkShard.get(k).add(2); } }
console.log('\n=== layer -> shard membership ===');
const spanning = [];
for (const [k, s] of [...blkShard.entries()].sort((a, b) => a[0] - b[0])) {
  const tag = s.size > 1 ? `SPANS ${[...s].join('+')}` : `shard ${[...s][0]}`;
  if (s.size > 1) spanning.push(k);
  console.log(`blk.${k}: ${tag} (${s.size > 1 ? 'MIXED' : [...blkShard.get(k)].length ? '' : ''}${h1.tensors.filter((t) => t.name.startsWith('blk.' + k + '.')).length}/${h2.tensors.filter((t) => t.name.startsWith('blk.' + k + '.')).length} tensors)`);
}
console.log(`\nlayers spanning both shards: ${spanning.length ? spanning.join(', ') : 'NONE'}`);
// also: where does shard 1 end / shard 2 begin (tensor index + name)
console.log(`shard 1 last tensor: #${h1.tensors.length - 1} ${h1.tensors[h1.tensors.length - 1].name}`);
console.log(`shard 2 first tensor: #0 ${h2.tensors[0].name}`);
