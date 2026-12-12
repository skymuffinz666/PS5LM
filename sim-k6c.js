'use strict';
// k6c offline analysis: reconstruct the EXACT read req shapes of the cold-prefill fill path
// from the MCT1 trace, and evaluate gap-tolerant span-merge variants before building anything.
//
// Trace geometry (from header): groups with tb[] = per-expert bytes of each tensor (l.experts[ip]).
// File layout: tensor ip is one contiguous [n_expert x tb[ip]] region; expert e slice at e*tb[ip].
// Current coalescer (read_fills direct_vram branch): merges consecutive fills (expert-sorted) when
//   file-adjacent (e2*tb == e1*tb + tb, i.e. experts consecutive) AND dst-adjacent (slots consecutive).
// Span-merge variant: merge across file gaps <= G experts; slot-mirroring assigns span slots
//   contiguously (expert e -> slot base + (e - e_first)); gap ("padding") slots are reserved during
//   the read, then freed. Capacity: group slot pool is shared by its layers; during cold fill the
//   free pool is a contiguous tail, so per-layer footprints are contiguous by construction.
const fs = require('fs');
const buf = fs.readFileSync('D:/AIProjects/PS5LM/bench/moe-cold-trace.bin');
let off = 4;
const u32 = () => { const v = buf.readUInt32LE(off); off += 4; return v; };
const i32 = () => { const v = buf.readInt32LE(off); off += 4; return v; };
const f64 = () => { const v = buf.readDoubleLE(off); off += 8; return v; };
const u64 = () => { const v = Number(buf.readBigUInt64LE(off)); off += 8; return v; };
const nLayer = u32(), nExpUsed = u32(), nGroup = u32();
const groups = [];
for (let g = 0; g < nGroup; g++) {
  const device = u32(), n_expert = u32(), n_layers = u32();
  const layers = []; for (let i = 0; i < n_layers; i++) layers.push(u32());
  const split = f64(), split_sum = f64();
  const ghb = u64(), dhb = u64(), align = u64();
  const nt = u32(); const tb = []; for (let i = 0; i < nt; i++) tb.push(u64());
  groups.push({ device, n_expert, layers, split, split_sum, ghb, dhb, align, tb, nt,
    expert_bytes: tb.reduce((a, b) => a + b, 0) });
}
const recs = [];
while (off + 12 <= buf.length) {
  const il = i32(), nu = i32(), ni = i32();
  if (il < 0 || il >= nLayer || nu <= 0 || ni < 0 || ni % nu !== 0 || off + 12 + 4 * ni > buf.length) break;
  const ids = []; for (let i = 0; i < ni; i++) ids.push(i32());
  recs.push({ il, nu, ni, ids });
}
const MiB = 1048576;
const SIZE = 7168 * MiB;
const PAD = (x, a) => (x + a - 1) & ~(a - 1);
for (const g of groups) {
  const budget = Math.trunc((SIZE * g.split) / g.split_sum * g.ghb / g.dhb);
  const alloc = (n) => g.tb.reduce((s, nb) => s + PAD(nb * (n + 1), g.align), 0);
  const max_slots = g.layers.length * g.n_expert;
  let n = 0;
  while (n < max_slots && alloc(n + 1) <= budget) n++;
  g.n_slots = n;
}
console.log(`trace: n_layer=${nLayer} recs=${recs.length}`);
for (const g of groups) console.log(`group dev=${g.device} layers=${g.layers.length} [${g.layers[0]}..${g.layers[g.layers.length - 1]}] n_expert=${g.n_expert} nt=${g.nt} tb=[${g.tb.map((b) => (b / 1024).toFixed(0) + 'K').join(',')}] n_slots=${g.n_slots}`);

// ---- plan() replay (faithful, same as sim-moetrace.js) ----
const NCLS = 12, HL = 1024;
const lru_of = new Map();
groups.forEach((g, gi) => { for (const il of g.layers) lru_of.set(il, gi); });
function mkState(g) {
  const n = g.n_slots;
  return { g, n,
    slot_map: new Map(g.layers.map((il) => [il, new Int32Array(g.n_expert).fill(n)])),
    key_of: new Int32Array(n).fill(-1),
    prev: Int32Array.from({ length: n }, (_, s) => s - 1),
    next: Int32Array.from({ length: n }, (_, s) => (s + 1 < n ? s + 1 : -1)),
    head: new Int32Array(NCLS).fill(-1), tail: new Int32Array(NCLS).fill(-1),
    list_of: new Int32Array(n), transient: new Uint8Array(n), n_filled: 0,
    crf: new Float32Array(nLayer * g.n_expert), last_use: new Int32Array(nLayer * g.n_expert).fill(-1),
    clock: new Int32Array(nLayer), seen: new Int32Array(g.n_expert), seen_gen: 0 };
}
const states = groups.map(mkState);
for (const st of states) { st.head[0] = 0; st.tail[0] = st.n - 1; }
function unlink(st, s) {
  const from = st.list_of[s];
  if (st.prev[s] >= 0) st.next[st.prev[s]] = st.next[s]; else st.head[from] = st.next[s];
  if (st.next[s] >= 0) st.prev[st.next[s]] = st.prev[s]; else st.tail[from] = st.prev[s];
}
function link_tail(st, s, c) { st.prev[s] = st.tail[c]; st.next[s] = -1; if (st.tail[c] >= 0) st.next[st.tail[c]] = s; else st.head[c] = s; st.tail[c] = s; st.list_of[s] = c; }
function link_head(st, s, c) { st.prev[s] = -1; st.next[s] = st.head[c]; if (st.head[c] >= 0) st.prev[st.head[c]] = s; else st.tail[c] = s; st.head[c] = s; st.list_of[s] = c; }
function class_of(st, key) { return Math.min(NCLS - 1, Math.floor(Math.log2(st.crf[key]))); }
function is_selected(st, il, key) { if (key < 0) return false; if (Math.floor(key / st.g.n_expert) !== il) return false; return st.seen[key % st.g.n_expert] === st.seen_gen; }
function candidate(st, c, il) { for (let s = st.head[c]; s >= 0; s = st.next[s]) if (!is_selected(st, il, st.key_of[s])) return s; return -1; }
function victim(st, il) {
  let res = -1, res_score = -1.0;
  for (let c = 0; c < NCLS; c++) {
    const s = candidate(st, c, il); if (s < 0) continue;
    const key = st.key_of[s];
    if (key < 0) return s;
    if (c === 0 && st.transient[s]) return s;
    const age = st.clock[(key / st.g.n_expert) | 0] - st.last_use[key];
    const score = age / Math.pow(2, c);
    if (score > res_score) { res = s; res_score = score; }
  }
  if (res < 0) throw new Error('no victim');
  return res;
}
function plan(st, rec) {
  const { il, ids, nu } = rec;
  const n_tokens = ids.length / nu;
  st.seen_gen++;
  const uniq = []; const seenLocal = new Set();
  for (const e of ids) if (!seenLocal.has(e)) { seenLocal.add(e); uniq.push(e); st.seen[e] = st.seen_gen; }
  if (uniq.length > st.n) throw new Error(`uniq > n_slots (il=${il})`);
  const slots = st.slot_map.get(il);
  const is_prefill = n_tokens > 8 && st.n_filled === st.n;
  const misses = []; let n_hit = 0;
  for (const e of uniq) {
    const key = il * st.g.n_expert + e;
    if (!is_prefill) { const dec = st.crf[key] * Math.pow(2, -(st.clock[il] - st.last_use[key]) / HL); st.crf[key] = dec + 1; st.last_use[key] = st.clock[il]; }
    if (slots[e] < st.n) { if (!is_prefill) { st.transient[slots[e]] = 0; const c = class_of(st, key); unlink(st, slots[e]); link_tail(st, slots[e], c); } n_hit++; }
    else misses.push(e);
  }
  misses.sort((a, b) => a - b);
  const fills = [];
  for (const e of misses) {
    const s = victim(st, il);
    if (st.key_of[s] >= 0) { const ok = st.key_of[s]; st.slot_map.get((ok / st.g.n_expert) | 0)[ok % st.g.n_expert] = st.n; }
    else st.n_filled++;
    const key = il * st.g.n_expert + e;
    st.key_of[s] = key; slots[e] = s;
    if (is_prefill) { st.transient[s] = 1; unlink(st, s); link_head(st, s, 0); }
    else { st.transient[s] = 0; const c = class_of(st, key); unlink(st, s); link_tail(st, s, c); }
    fills.push({ e, s });
  }
  if (!is_prefill) st.clock[il] += n_tokens;
  return { fills, n_hit, is_prefill, n_tokens };
}

// ---- sweeps ----
const sweeps = [];
let cur = null;
for (const r of recs) {
  if (!cur || r.il <= cur.lastIl) { cur = { lastIl: -1, recs: [] }; sweeps.push(cur); }
  cur.lastIl = r.il; cur.recs.push(r);
}

// ---- req-shape builders ----
// V0: current direct_vram coalescer. fills (expert-sorted) per tensor: merge iff experts consecutive AND slots consecutive.
function reqsV0(fills, tb) {
  const out = []; // {ip, n_fills, bytes}
  for (let ip = 0; ip < tb.length; ip++) {
    let nreq = 0, prevEndOff = -1, prevEndDst = -1;
    for (const f of fills) {
      const fo = f.e * tb[ip], dst = f.s * tb[ip];
      if (nreq > 0 && fo === prevEndOff && dst === prevEndDst) { /* merged */ }
      else nreq++;
      prevEndOff = fo + tb[ip]; prevEndDst = dst + tb[ip];
    }
    out.push({ ip, nreq, fills: fills.length });
  }
  return out;
}
// VG(G): span-merge with gap tolerance G (experts), slot-mirroring. Returns per-tensor req counts +
// span stats (same spans for all tensors; bytes differ by tb). Also checks per-layer slot footprint.
function reqsVG(fills, tb, G) {
  // form spans over expert indices
  const spans = []; // {first, last}
  for (const f of fills) {
    const e = f.e;
    if (spans.length && e - spans[spans.length - 1].last - 1 <= G) spans[spans.length - 1].last = e;
    else spans.push({ first: e, last: e });
  }
  // mirror slots: contiguous run per span (capacity: sum of span lens <= group n_slots tracked by caller)
  let nreq = 0, padSlots = 0, usedSlots = 0;
  for (const sp of spans) { const len = sp.last - sp.first + 1; nreq++; usedSlots += len; padSlots += len - 1; }
  return { spans, nreq_per_tensor: nreq, usedSlots, padSlots, fills: fills.length };
}

// ---- run + analyze ----
const variants = [0, 1, 2, 4, 999];
const perSweep = [];
const groupCap = groups.map((g) => g.n_slots);
// slot model: live = filled experts (one slot per fill, V0 semantics; identical for all variants --
// the staging variant never puts padding in slots, the mirror variant pads only during the read).
// mirror peak per record = live + padding; fragmentation of released padding is NOT modeled (optimistic).
const gLive = groups.map(() => 0);
const gCapWorst = variants.slice(1).map(() => groups.map(() => 0));
const gCapViol = variants.slice(1).map(() => groups.map(() => 0));
let v0Tot = { ranges: 0, bytes: 0 }, vgTot = variants.slice(1).map(() => ({ ranges: 0, bytes: 0 }));

sweeps.forEach((sw, si) => {
  const row = { si, ntok: sw.recs[0].ni / sw.recs[0].nu, fills: 0, mib: 0, v0: { ranges: 0 }, vg: {} };
  for (const v of variants) row.vg['G' + v] = { ranges: 0, mib: 0 };
  for (const r of sw.recs) {
    const gi = lru_of.get(r.il);
    const g = groups[gi];
    const res = plan(states[gi], r);
    if (res.fills.length === 0) continue;
    const fills = res.fills;
    row.fills += fills.length;
    const bytesFills = fills.reduce((s, f) => s + g.expert_bytes, 0);
    row.mib += bytesFills / MiB;
    gLive[gi] += fills.length; // live slots (V0 semantics), once per record
    // V0
    const v0 = reqsV0(fills, g.tb);
    const v0ranges = v0.reduce((s, x) => s + x.nreq, 0);
    row.v0.ranges += v0ranges;
    v0Tot.ranges += v0ranges; v0Tot.bytes += bytesFills;
    // VG variants
    for (const v of variants.slice(1)) {
      const vi = variants.indexOf(v) - 1;
      const vg = reqsVG(fills, g.tb, v === 999 ? 1e9 : v);
      row.vg['G' + v].ranges += vg.nreq_per_tensor * g.nt;
      let vgBytes = 0;
      for (const sp of vg.spans) for (const tbv of g.tb) vgBytes += (sp.last - sp.first + 1) * tbv;
      row.vg['G' + v].mib += vgBytes / MiB;
      vgTot[vi].ranges += vg.nreq_per_tensor * g.nt;
      vgTot[vi].bytes += vgBytes;
      const pad = vg.usedSlots - vg.fills; // transient padding slots (mirror variant only)
      const peak = gLive[gi] + pad;
      gCapWorst[vi][gi] = Math.max(gCapWorst[vi][gi], peak / groupCap[gi]);
      if (peak > groupCap[gi]) gCapViol[vi][gi]++;
    }
  }
  perSweep.push(row);
});

console.log('\n--- per-sweep req shapes (ranges = VFS calls for the whole layer sweep; mib = bytes read) ---');
console.log('sweep ntok  fills   mib    | V0 ranges | G1 rng/mib/amp | G2 rng/mib/amp | G4 rng/mib/amp | Ginf rng/mib/amp');
for (const row of perSweep) {
  const amp = (v) => (row.vg['G' + v].mib / row.mib).toFixed(2);
  console.log(`${String(row.si).padStart(2)} ${String(row.ntok).padStart(5)} ${String(row.fills).padStart(6)} ${row.mib.toFixed(0).padStart(6)}  | ${String(row.v0.ranges).padStart(9)} | ${String(row.vg.G1.ranges).padStart(3)} ${row.vg.G1.mib.toFixed(0).padStart(5)} ${amp(1).padStart(6)} | ${String(row.vg.G2.ranges).padStart(3)} ${row.vg.G2.mib.toFixed(0).padStart(5)} ${amp(2).padStart(6)} | ${String(row.vg.G4.ranges).padStart(3)} ${row.vg.G4.mib.toFixed(0).padStart(5)} ${amp(4).padStart(6)} | ${String(row.vg.G999.ranges).padStart(4)} ${row.vg.G999.mib.toFixed(0).padStart(5)} ${amp(999).padStart(6)}`);
}
console.log('\n--- totals ---');
console.log(`V0 (current):  ${v0Tot.ranges} ranges, ${(v0Tot.bytes / MiB).toFixed(0)} MiB, avg ${(v0Tot.bytes / v0Tot.ranges / 1024).toFixed(0)} KiB/range`);
for (let i = 0; i < variants.length - 1; i++) {
  const v = variants[i + 1], t = vgTot[i];
  console.log(`G${v === 999 ? 'inf' : v}: ${t.ranges} ranges (${(100 * t.ranges / v0Tot.ranges).toFixed(0)}% of V0), ${(t.bytes / MiB).toFixed(0)} MiB (amp ${(t.bytes / v0Tot.bytes).toFixed(2)}), avg ${(t.bytes / t.ranges / 1024).toFixed(0)} KiB/range`);
  console.log(`   mirror slot-cap: worst live+pad/cap per group = ${gCapWorst[i].map((w, gi) => `g${gi}:${(100 * w).toFixed(0)}%`).join(' ')}  viol-records=${gCapViol[i].map((c, gi) => `g${gi}:${c}`).join(' ')}`);
}
console.log(`live slot consumption (all variants): ${groups.map((g, gi) => `g${gi}:${gLive[gi]}/${g.n_slots}`).join(' ')}`);

// ---- time projection ----
// measured anchors: fill path V0 = 555-605 MiB/s effective (DUMP + cold report).
// bench-read (O_DIRECT random x1): 256K -> 125 MB/s (2.05 ms), 1M -> 373 MB/s (2.81 ms).
// bench-read (buffered sequential cold 8M): 1708 MB/s.
// Model: t = calls * c_par + bytes / r(size), c_par = per-call serialized cost / effective parallelism.
// Calibrate c_par + r on V0 DUMP point is underdetermined; project RELATIVE to V0 under two hypotheses:
//   H1 (call-dominated): per-call cost dominates; rate grows with size (overhead amortization).
//   H2 (byte-dominated): rate ~flat 600 MiB/s; extra bytes are pure cost.
function proj(t, amp) {
  const dCalls = 1 - t.ranges / v0Tot.ranges;
  const h1 = dCalls; // upper bound: save the full call-proportional share of read time
  const h2 = 1 / amp - (1 - t.bytes / v0Tot.bytes) * 0; // bytes time ratio
  return { dCalls, amp, h1_save_pct: +(100 * dCalls).toFixed(0), h2_time_ratio: +(t.bytes / v0Tot.bytes).toFixed(2) };
}
console.log('\n--- projection vs V0 (read-time shares; V0 read ~10.8 s measured) ---');
for (let i = 0; i < variants.length - 1; i++) {
  const v = variants[i + 1], t = vgTot[i];
  const p = proj(t);
  console.log(`G${v === 999 ? 'inf' : v}: calls -${p.dCalls ? (100 * (1 - t.ranges / v0Tot.ranges)).toFixed(0) : 0}% | bytes x${(t.bytes / v0Tot.bytes).toFixed(2)} | H1(call-dom) best-case save ~${(10.8 * (1 - t.ranges / v0Tot.ranges)).toFixed(1)} s | H2(byte-dom) time x${(t.bytes / v0Tot.bytes).toFixed(2)} (${(10.8 * t.bytes / v0Tot.bytes).toFixed(1)} s)`);
}
fs.writeFileSync('D:/AIProjects/PS5LM/bench/k6c-shape-sim.json', JSON.stringify({ perSweep, v0Tot, vgTot: vgTot.map((t, i) => ({ G: variants[i + 1], ...t })) }, null, 1));
console.log('\nsaved bench/k6c-shape-sim.json');
