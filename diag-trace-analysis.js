const fs = require('fs');
const buf = fs.readFileSync('D:/AIProjects/PS5LM/bench/moe-cold-trace.bin');
// --- verify header bytes 124..216 (split/split_sum/host_bytes region of group 0) ---
console.log('header bytes 124..216 hex:', buf.slice(124, 216).toString('hex').replace(/(..)/g, '$1 ').trim());
// --- walk all records with strict validation ---
let off = 416;
const recs = [];
let anomalies = 0;
while (off + 12 <= buf.length) {
  const il = buf.readInt32LE(off), nu = buf.readInt32LE(off + 4), ni = buf.readInt32LE(off + 8);
  const ok = il >= 0 && il <= 40 && nu >= 0 && nu <= 300 && ni >= 0 && ni % 8 === 0 && ni / 8 <= 512 && off + 12 + 4 * ni <= buf.length;
  if (!ok) {
    anomalies++;
    if (anomalies <= 3) console.log(`ANOMALY #${anomalies} at rec=${recs.length} off=${off}: il=${il} nu=${nu} ni=${ni}`);
    break;
  }
  const ids = []; for (let i = 0; i < ni; i++) ids.push(buf.readInt32LE(off + 12 + 4 * i));
  recs.push({ il, nu, ni, ids, off });
  off += 12 + 4 * ni;
}
console.log(`clean records=${recs.length} anomaly_at=${off} remaining=${buf.length - off}`);
// --- ni histogram ---
const hist = new Map();
for (const r of recs) hist.set(r.ni, (hist.get(r.ni) || 0) + 1);
console.log('ni histogram:', [...hist.entries()].sort((a, b) => a[0] - b[0]).map(([k, v]) => `${k}:${v}`).join(' '));
// --- sweeps: consecutive records with increasing il form one lookup batch ---
const sweeps = [];
let cur = null;
for (const r of recs) {
  if (!cur || r.il <= cur.lastIl) { cur = { start: recs.indexOf(r), lastIl: -1, recs: [] }; sweeps.push(cur); }
  cur.lastIl = r.il; cur.recs.push(r);
}
console.log(`sweeps=${sweeps.length}`);
sweeps.slice(0, 30).forEach((s, i) => {
  const nis = [...new Set(s.recs.map((r) => r.ni))];
  console.log(`  sweep ${i}: n_recs=${s.recs.length} il_range=[${s.recs[0].il}..${s.recs[s.recs.length - 1].il}] ni=${nis.join('/')}`);
});
if (sweeps.length > 30) console.log(`  ... ${sweeps.length - 30} more sweeps`);
// --- distinct experts per sweep (for prefill-sized sweeps) ---
const big = sweeps.filter((s) => s.recs.some((r) => r.ni >= 512));
console.log(`sweeps with ni>=512: ${big.length}`);
for (const s of big.slice(0, 12)) {
  const all = new Set(); for (const r of s.recs) for (const id of r.ids) all.add(id);
  console.log(`  big sweep @rec${s.start}: n_recs=${s.recs.length} ni=${s.recs[0].ni} distinct_experts_union=${all.size} il0_ids_head=${s.recs[0].ids.slice(0, 8).join(',')}`);
}
