const fs = require('fs');
const buf = fs.readFileSync('D:/AIProjects/PS5LM/bench/moe-cold-trace.bin');
console.log('size', buf.length);
console.log('head hex:', buf.slice(0, 96).toString('hex').replace(/(..)/g, '$1 ').trim());
let off = 4;
const u32 = () => { const v = buf.readUInt32LE(off); off += 4; return v; };
const f64 = () => { const v = buf.readDoubleLE(off); off += 8; return v; };
const u64 = () => { const v = Number(buf.readBigUInt64LE(off)); off += 8; return v; };
console.log('layers.size =', u32());
console.log('n_expert_used =', u32());
console.log('groups.size =', u32());
for (let g = 0; g < 2; g++) {
  const device = u32(), n_expert = u32(), n_layers = u32();
  console.log(`group ${g}: device=${device} n_expert=${n_expert} n_layers=${n_layers} (off now ${off})`);
  if (n_layers > 1000 || n_expert > 100000) { console.log('  -> garbage, stopping'); break; }
  const layers = []; for (let i = 0; i < n_layers; i++) layers.push(u32());
  console.log('  layers:', layers.join(','));
  const split = f64(), split_sum = f64();
  console.log('  split=', split, 'split_sum=', split_sum);
  const ghb = u64(), dhb = u64(), align = u64();
  console.log('  host_bytes=', ghb, 'dev_host_bytes=', dhb, 'align=', align);
  const nt = u32();
  console.log('  n_tensors=', nt);
  const tb = []; for (let i = 0; i < nt; i++) tb.push(u64());
  console.log('  tensor nb[2]:', tb.join(','));
  if (g === 0) break;
}
console.log('header end off =', off, '-> first record starts here');
// first record
if (off + 12 <= buf.length) {
  const il = buf.readInt32LE(off), nu = buf.readInt32LE(off + 4), ni = buf.readInt32LE(off + 8);
  console.log(`rec0: il=${il} n_used=${nu} n_ids=${ni}`);
  const ids = []; for (let i = 0; i < Math.min(ni, 16); i++) ids.push(buf.readInt32LE(off + 12 + 4 * i));
  console.log('  first ids:', ids.join(','));
}
