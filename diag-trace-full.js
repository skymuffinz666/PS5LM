const fs = require('fs');
const buf = fs.readFileSync('D:/AIProjects/PS5LM/bench/moe-cold-trace.bin');
let off = 4;
const u32 = () => { const v = buf.readUInt32LE(off); off += 4; return v; };
const i32 = () => { const v = buf.readInt32LE(off); off += 4; return v; };
const f64 = () => { const v = buf.readDoubleLE(off); off += 8; return v; };
const u64 = () => { const v = Number(buf.readBigUInt64LE(off)); off += 8; return v; };
const nLayer = u32(), nExpUsed = u32(), nGroup = u32();
console.log(`layers=${nLayer} n_expert_used=${nExpUsed} groups=${nGroup}`);
const groups = [];
for (let g = 0; g < nGroup; g++) {
  const device = u32(), n_expert = u32(), n_layers = u32();
  const layers = []; for (let i = 0; i < n_layers; i++) layers.push(u32());
  const split = f64(), split_sum = f64();
  const ghb = u64(), dhb = u64(), align = u64();
  const nt = u32();
  const tb = []; for (let i = 0; i < nt; i++) tb.push(u64());
  const expert_bytes = tb.reduce((a, b) => a + b, 0);
  groups.push({ device, n_expert, layers, split, split_sum, ghb, dhb, align, nt, tb, expert_bytes });
  console.log(`group ${g}: device=${device} n_expert=${n_expert} layers=[${layers[0]}..${layers[layers.length - 1]}] (${n_layers}) split=${split} split_sum=${split_sum} host_bytes=${ghb} dev_host_bytes=${dhb} align=${align} n_tensors=${nt} nb2=[${tb.join(',')}] expert_bytes=${expert_bytes}`);
}
console.log('header_end =', off);
// walk records
const recs = [];
let recBytes = 0;
while (off + 12 <= buf.length) {
  const il = i32(), nu = i32(), ni = i32();
  if (ni < 0 || off + 12 + 4 * ni > buf.length) { console.log(`truncated/bad record at off=${off}: il=${il} nu=${nu} ni=${ni}`); break; }
  const ids = []; for (let i = 0; i < ni; i++) ids.push(i32());
  off += 12 + 4 * ni;
  recs.push({ il, nu, ni, ids, at: recBytes });
  recBytes += 12 + 4 * ni;
}
console.log(`records=${recs.length} consumed_to=${off} of ${buf.length}`);
// histogram of ni
const hist = new Map();
for (const r of recs) hist.set(r.ni, (hist.get(r.ni) || 0) + 1);
console.log('n_ids histogram:', [...hist.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}x${v}`).join(' '));
// first 20 records: il, nu, ni, first ids
console.log('first 20 records:');
recs.slice(0, 20).forEach((r, i) => console.log(`  ${i}: il=${r.il} nu=${r.nu} ni=${r.ni} ids0=[${r.ids.slice(0, 8).join(',')}]`));
// distinct il values and counts
const ilHist = new Map();
for (const r of recs) ilHist.set(r.il, (ilHist.get(r.il) || 0) + 1);
console.log('il histogram (top):', [...ilHist.entries()].sort((a, b) => a[0] - b[0]).map(([k, v]) => `${k}:${v}`).join(' '));
