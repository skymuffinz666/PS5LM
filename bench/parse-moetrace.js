// Parse an MCT1 MoE-cache trace: geometry + per-layer expert stats + LRU hit-rate
// simulation at several --moe-cache-mib sizes. Usage: node parse-moetrace.js <trace-file> [cache-mib,...]
const fs = require('fs');
const buf = fs.readFileSync(process.argv[2]);
const MiB = 1048576;
const sizes = (process.argv[3] || '7168,8192,9216,10240,12288,16384').split(',').map(Number);

let off = 0;
const u32 = () => buf.readUInt32LE(off); off += 4;
const i32 = () => buf.readInt32LE(off); off += 4;
const u64 = () => { const v = Number(buf.readBigUInt64LE(off)); off += 8; return v; };
const f64 = () => { const v = buf.readDoubleLE(off); off += 8; return v; };

const magic = buf.slice(0, 4).toString();
if (magic !== 'MCT1') { console.error('not MCT1:', magic, buf.length, 'bytes'); process.exit(1); }
const n_layer = u32(), n_expert_used = u32(), n_group = u32();
const groups = [];
for (let g = 0; g < n_group; g++) {
  const device = u32(), n_expert = u32(), n_layers = u32();
  const layers = []; for (let i = 0; i < n_layers; i++) layers.push(u32());
  const split = f64(), split_sum = f64();
  const group_host_bytes = u64(), device_host_bytes = u64(), alignment = u64();
  const n_tensors = u32();
  const tensor_bytes = []; for (let i = 0; i < n_tensors; i++) tensor_bytes.push(u64());
  groups.push({ device, n_expert, layers, split, split_sum, group_host_bytes, device_host_bytes, alignment, n_tensors, tensor_bytes });
}
const header_end = off;
const expert_bytes = groups.map((g) => g.tensor_bytes.reduce((a, b) => a + b, 0));

// records
const recs = [];
while (off + 12 <= buf.length) {
  const layer = i32(), n_used = i32(), n_ids = i32();
  if (n_ids < 0 || off + 12 + 4 * n_ids > buf.length) break;
  const ids = []; for (let i = 0; i < n_ids; i++) ids.push(i32());
  off += 12;
  recs.push({ layer, n_used, ids });
  off += 4 * n_ids;
}

console.log('=== geometry ===');
console.log(`n_layer=${n_layer} n_expert_used=${n_expert_used} n_group=${n_group}`);
groups.forEach((g, i) => console.log(`group ${i}: device=${g.device} n_expert=${g.n_expert} n_layers=${g.layers.size ? 0 : g.layers.length} split=${g.split.toFixed(3)} split_sum=${g.split_sum.toFixed(3)} host_bytes=${g.group_host_bytes} expert_bytes=${expert_bytes[i]} tensors=${g.n_tensors}`));
console.log(`records=${recs.length} trailing_bytes=${buf.length - off}`);

// per-layer distinct experts + record counts
const byLayer = new Map();
for (const r of recs) {
  let e = byLayer.get(r.layer);
  if (!e) { e = { recs: 0, ids: 0, distinct: new Set(), n_used: r.n_used }; byLayer.set(r.layer, e); }
  e.recs++; e.ids += r.ids.length;
  for (const id of r.ids) e.distinct.add(id);
}
console.log('=== per-layer ===');
for (const [l, e] of [...byLayer.entries()].sort((a, b) => a[0] - b[0])) {
  console.log(`layer ${l}: recs=${e.recs} ids=${e.ids} distinct_experts=${e.distinct.size}/${groups[0].n_expert} n_used=${e.n_used}`);
}

// LRU simulation: capacity in slots per layer = floor(mib*MiB / expert_bytes)
// (group host_bytes is the whole group's expert storage; slots = floor(budget/expert_bytes))
function simulate(capSlots) {
  const lru = new Map(); // layer -> Map<expert, seq>
  let seq = 0, hits = 0, total = 0;
  for (const r of recs) {
    let m = lru.get(r.layer);
    if (!m) { m = new Map(); lru.set(r.layer, m); }
    for (const id of r.ids) {
      total++;
      if (m.has(id)) { hits++; m.delete(id); m.set(id, seq++); }
      else {
        m.set(id, seq++);
        if (m.size > capSlots) {
          // evict oldest
          let oldest = -1, oldestK = -1;
          for (const [k, v] of m) if (v < oldest || oldest === -1) { oldest = v; oldestK = k; }
          m.delete(oldestK);
        }
      }
    }
  }
  return { hits, total, rate: total ? hits / total : 0 };
}
console.log('=== LRU hit-rate by cache size ===');
for (const mib of sizes) {
  const cap = Math.floor((mib * MiB) / expert_bytes[0]);
  const s = simulate(cap);
  console.log(`${mib} MiB -> ${cap} slots/layer: hits ${s.hits}/${s.total} = ${(s.rate * 100).toFixed(2)}%`);
}
