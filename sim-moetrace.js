'use strict';
// Faithful sim of llama_moe_cache plan() over the MCT1 cold-prefill trace.
// Replicates: classified LRU (12 classes), CRF (half-life 1024), prefill_protect (>8 tok, cache full),
// transient recycling, victim() age/2^class, cpu_share=0 (moe-stream), n_zero=0, align from header.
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
  groups.push({ device, n_expert, layers, split, split_sum, ghb, dhb, align, tb,
    expert_bytes: tb.reduce((a, b) => a + b, 0) });
}
const header_end = off;
// records (skip truncated tail)
const recs = [];
while (off + 12 <= buf.length) {
  const il = i32(), nu = i32(), ni = i32();
  if (il < 0 || il >= nLayer || nu <= 0 || ni < 0 || ni % nu !== 0 || off + 12 + 4 * ni > buf.length) break;
  const ids = []; for (let i = 0; i < ni; i++) ids.push(i32());
  recs.push({ il, nu, ni, ids });
}
const MiB = 1048576;
// ctor budget + n_slots replication
const SIZE = 7168 * MiB;
const PAD = (x, a) => (x + a - 1) & ~(a - 1);
for (const g of groups) {
  const budget = Math.trunc((SIZE * g.split) / g.split_sum * g.ghb / g.dhb);
  const alloc = (n) => g.tb.reduce((s, nb) => s + PAD(nb * (n + 1), g.align), 0);
  const max_slots = g.layers.length * g.n_expert;
  let n = 0;
  while (n < max_slots && alloc(n + 1) <= budget) n++;
  g.n_slots = n; g.budget = budget;
  g.coverage = 100 * n / max_slots;
}
console.log(`header: n_layer=${nLayer} n_exp_used=${nExpUsed} groups=${nGroup} recs=${recs.length} (truncated tail skipped)`);
for (const g of groups) console.log(`group ${g.device} layers[${g.layers[0]}..${g.layers[g.layers.length - 1]}] expert_bytes=${g.expert_bytes} budget_MiB=${(g.budget / MiB).toFixed(1)} n_slots=${g.n_slots}/${g.layers.length * g.n_expert} (${g.coverage.toFixed(1)}%) = ${(g.n_slots / (g.layers.length * nExpUsed)).toFixed(1)} tok-worth`);
// group of each layer
const lru_of = new Map();
groups.forEach((g, gi) => { for (const il of g.layers) lru_of.set(il, gi); });
// ---- per-group LRU state ----
const NCLS = 12, HL = 1024;
function mkState(g) {
  const n = g.n_slots;
  return {
    g, n,
    slot_map: new Map(g.layers.map((il) => [il, new Int32Array(g.n_expert).fill(n)])),
    key_of: new Int32Array(n).fill(-1),
    prev: Int32Array.from({ length: n }, (_, s) => s - 1),
    next: Int32Array.from({ length: n }, (_, s) => (s + 1 < n ? s + 1 : -1)),
    head: new Int32Array(NCLS).fill(-1), tail: new Int32Array(NCLS).fill(-1),
    list_of: new Int32Array(n), transient: new Uint8Array(n),
    n_filled: 0,
    crf: new Float32Array(nLayer * g.n_expert),
    last_use: new Int32Array(nLayer * g.n_expert).fill(-1),
    clock: new Int32Array(nLayer),
    seen: new Int32Array(g.n_expert), seen_gen: 0,
  };
}
const states = groups.map(mkState);
for (const st of states) { st.head[0] = 0; st.tail[0] = st.n - 1; }
function unlink(st, s) {
  const from = st.list_of[s];
  if (st.prev[s] >= 0) st.next[st.prev[s]] = st.next[s]; else st.head[from] = st.next[s];
  if (st.next[s] >= 0) st.prev[st.next[s]] = st.prev[s]; else st.tail[from] = st.prev[s];
}
function link_tail(st, s, c) {
  st.prev[s] = st.tail[c]; st.next[s] = -1;
  if (st.tail[c] >= 0) st.next[st.tail[c]] = s; else st.head[c] = s;
  st.tail[c] = s; st.list_of[s] = c;
}
function link_head(st, s, c) {
  st.prev[s] = -1; st.next[s] = st.head[c];
  if (st.head[c] >= 0) st.prev[st.head[c]] = s; else st.tail[c] = s;
  st.head[c] = s; st.list_of[s] = c;
}
function class_of(st, key) { return Math.min(NCLS - 1, Math.floor(Math.log2(st.crf[key]))); }
function is_selected(st, il, key) {
  if (key < 0) return false;
  if (Math.floor(key / st.g.n_expert) !== il) return false;
  return st.seen[key % st.g.n_expert] === st.seen_gen;
}
function candidate(st, c, il) {
  for (let s = st.head[c]; s >= 0; s = st.next[s]) if (!is_selected(st, il, st.key_of[s])) return s;
  return -1;
}
function victim(st, il) {
  let res = -1, res_score = -1.0;
  for (let c = 0; c < NCLS; c++) {
    const s = candidate(st, c, il);
    if (s < 0) continue;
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
  if (st.seen_gen === 0x7fffffff) { st.seen.fill(0); st.seen_gen = 1; }
  const uniq = [];
  const seenLocal = new Set();
  for (const e of ids) if (!seenLocal.has(e)) { seenLocal.add(e); uniq.push(e); st.seen[e] = st.seen_gen; }
  if (uniq.length > st.n) throw new Error(`uniq ${uniq.length} > n_slots ${st.n} (il=${il})`);
  const slots = st.slot_map.get(il);
  const is_prefill = n_tokens > 8 && st.n_filled === st.n; // prefill_protect=true default
  const misses = [];
  let n_hit = 0;
  for (const e of uniq) {
    const key = il * st.g.n_expert + e;
    if (!is_prefill) {
      const dec = st.crf[key] * Math.pow(2, -(st.clock[il] - st.last_use[key]) / HL);
      st.crf[key] = dec + 1.0; st.last_use[key] = st.clock[il];
    }
    if (slots[e] < st.n) {
      if (!is_prefill) { st.transient[slots[e]] = 0; const c = class_of(st, key); unlink(st, slots[e]); link_tail(st, slots[e], c); }
      n_hit++;
    } else misses.push(e);
  }
  // cpu_share=0 -> no cpu diversion
  misses.sort((a, b) => a - b);
  const fills = [];
  for (const e of misses) {
    const s = victim(st, il);
    if (st.key_of[s] >= 0) {
      const ok = st.key_of[s];
      st.slot_map.get((ok / st.g.n_expert) | 0)[ok % st.g.n_expert] = st.n;
    } else st.n_filled++;
    const key = il * st.g.n_expert + e;
    st.key_of[s] = key; slots[e] = s;
    if (is_prefill) { st.transient[s] = 1; unlink(st, s); link_head(st, s, 0); }
    else { st.transient[s] = 0; const c = class_of(st, key); unlink(st, s); link_tail(st, s, c); }
    fills.push(e);
  }
  if (!is_prefill) st.clock[il] += n_tokens;
  return { n_hit, n_distinct: uniq.length, fills, is_prefill, n_tokens };
}
// ---- run, grouped into sweeps (ascending-il runs) ----
const sweeps = [];
let cur = null;
for (const r of recs) {
  if (!cur || r.il <= cur.lastIl) { cur = { lastIl: -1, recs: [] }; sweeps.push(cur); }
  cur.lastIl = r.il; cur.recs.push(r);
}
const out = [];
let cumFillBytes = 0, cumHits = 0, cumMisses = 0;
sweeps.forEach((sw, si) => {
  const perG = groups.map(() => ({ fills: 0, bytes: 0, hit: 0, distinct: 0 }));
  let ip = null;
  for (const r of sw.recs) {
    const gi = lru_of.get(r.il);
    const res = plan(states[gi], r);
    const b = res.fills.length * groups[gi].expert_bytes;
    perG[gi].fills += res.fills.length; perG[gi].bytes += b;
    perG[gi].hit += res.n_hit; perG[gi].distinct += res.n_distinct;
    ip = res.is_prefill;
  }
  const totBytes = perG.reduce((s, p) => s + p.bytes, 0);
  const totFills = perG.reduce((s, p) => s + p.fills, 0);
  const totHit = perG.reduce((s, p) => s + p.hit, 0);
  const totDist = perG.reduce((s, p) => s + p.distinct, 0);
  cumFillBytes += totBytes; cumHits += totHit; cumMisses += totFills;
  const il0 = sw.recs[0].il, il1 = sw.recs[sw.recs.length - 1].il;
  const nt = sw.recs[0].ni / sw.recs[0].nu;
  out.push({ si, il: `${il0}..${il1}`, nrec: sw.recs.length, n_tokens: nt, is_prefill: ip,
    perG: perG.map((p) => ({ f: p.fills, mib: +(p.bytes / MiB).toFixed(1), hit: p.hit, d: p.distinct })),
    fill_mib: +(totBytes / MiB).toFixed(1), fills: totFills, hit_ids: totHit, cum_mib: +(cumFillBytes / MiB).toFixed(1) });
});
console.log('\n--- per-sweep simulation ---');
for (const o of out) console.log(`sweep ${String(o.si).padStart(2)} il=${o.il.padEnd(6)} nrec=${String(o.nrec).padStart(2)} ntok=${String(o.n_tokens).padStart(4)} prefill=${o.is_prefill ? 'Y' : 'n'} | fills/g=[${o.perG.map((p) => p.f).join(',')}] mib/g=[${o.perG.map((p) => p.mib).join(',')}] | fill=${o.fill_mib} MiB (${o.fills} experts) cum=${o.cum_mib} MiB | hit_ids=${o.hit_ids}`);
const totIds = out.reduce((s, o) => s + o.hit_ids, 0) + out.reduce((s, o) => s + o.fills, 0);
console.log(`\nTOTAL cold trace: fill=${(cumFillBytes / MiB).toFixed(1)} MiB, fills=${cumMisses}, hit_ids=${cumHits}, distinct-miss-rate=${(100 * cumMisses / totIds).toFixed(2)}% of ids`);
console.log(`cache coverage: ${(100 * groups.reduce((s, g) => s + g.n_slots, 0) / groups.reduce((s, g) => s + g.layers.length * g.n_expert, 0)).toFixed(1)}% of (layer,expert) pairs; working set per full sweep = ${(groups.reduce((s, g) => s + g.layers.length * g.n_expert * g.expert_bytes, 0) / (1024 * MiB)).toFixed(0)} MiB... `);
const ws = groups.reduce((s, g) => s + g.layers.length * g.n_expert * g.expert_bytes, 0) / MiB;
console.log(`full working set = ${ws.toFixed(0)} MiB; cache = ${(groups.reduce((s, g) => s + g.n_slots * g.expert_bytes, 0) / MiB).toFixed(0)} MiB`);
fs.writeFileSync('D:/AIProjects/PS5LM/bench/moe-trace-sim.json', JSON.stringify({ groups: groups.map((g) => ({ n_slots: g.n_slots, expert_bytes: g.expert_bytes, layers: g.layers.length })), sweeps: out, cum_mib: cumFillBytes / MiB }, null, 1));
console.log('saved bench/moe-trace-sim.json');
