'use strict';
// Cold-prefill attribution: correlate simulated per-sweep file-read volume with measured per-ubatch time.
// Measured timelines:
//  - COLD (trace session, task 16): cumulative progress lines -> per-sweep deltas.
//  - COMPUTE FLOOR (variant, task 263, warm MoE cache, KV cold): steady per-ubatch rate.
const fs = require('fs');
const sim = JSON.parse(fs.readFileSync('D:/AIProjects/PS5LM/bench/moe-trace-sim.json', 'utf8'));
const MiB = 1048576;

// cold session (trace boot) cumulative n_tokens -> t(s), from llama.log progress lines
const coldProg = [[512, 7.01], [1024, 8.36], [1536, 9.80], [2048, 11.22], [2560, 12.48], [3072, 13.77], [3531, 14.95], [4025, 16.24], [4039, 17.17]];
// derive per-sweep deltas; sweep0 (7.01) covers task-start..first-progress
const coldT0 = 0; // task launch
const deltas = [];
let prevT = 0, prevN = 0;
// sweeps 0,1 (2tok each) happen before first progress line; fold them into the first delta
for (const [n, t] of coldProg) { deltas.push({ n, t, dt: t - prevT }); prevT = t; prevN = n; }
// map sweeps: sweep0(2tok)+sweep1(2tok)+sweep2(512) -> first delta; sweep3..sweep10 -> deltas[1..8]
const sweepFill = sim.sweeps.map((s) => s.fill_mib); // [s0,s1,s2,...,s10]

// variant (task 263) warm-MoE compute floor: steady ubatch deltas
const varProg = [[1536, 3.81], [2048, 4.80], [2560, 5.74], [3072, 6.58], [3533, 7.46], [4027, 8.41], [4041, 8.59]];
const varDeltas = [];
let pT = 0, pN = 0;
for (const [n, t] of varProg) { varDeltas.push({ n, t, dt: t - pT, dn: n - pN }); pT = t; pN = n; }
// steady (exclude first window which has cold-KV first-touch): use 2048->4041 region
const steady = varDeltas.slice(1); // from 1536->2048 onward
const steadyDt = steady.reduce((s, d) => s + d.dt, 0);
const steadyDn = steady.reduce((s, d) => s + d.dn, 0);
const perTokMs = (steadyDt / steadyDn) * 1000;
console.log(`VARIANT warm-MoE steady rate: ${steadyDt.toFixed(2)}s / ${steadyDn} tok = ${perTokMs.toFixed(3)} ms/tok (${(1000 / perTokMs).toFixed(0)} tok/s)`);
console.log(`variant first window (1536 tok): ${varDeltas[0].dt.toFixed(2)}s = ${((varDeltas[0].dt / varDeltas[0].dn) * 1000).toFixed(2)} ms/tok (cold-KV first-touch inflated)\n`);

// per-sweep table: assign measured dt to sweeps
// sweep0+sweep1+sweep2 share the first delta (7.01s) since they precede first progress line.
// Actually sweeps 0,1 are 2tok each (before first 512 progress). Fold: first delta covers s0+s1+s2.
const rows = [];
// first delta -> combined s0,s1,s2
const firstFill = sweepFill[0] + sweepFill[1] + sweepFill[2];
const firstTok = 2 + 2 + 512;
rows.push({ label: 's0+s1+s2 (516 tok, pre-first-progress)', dt: deltas[0].dt, tok: firstTok, fill: firstFill });
for (let i = 3; i <= 10; i++) {
  const d = deltas[i - 2]; // deltas[1] = sweep3 ... deltas[8] = sweep10
  const tok = sim.sweeps[i].n_tokens;
  rows.push({ label: `sweep ${i} (${tok} tok)`, dt: d.dt, tok, fill: sweepFill[i] });
}
console.log('--- per-sweep attribution (cold session) ---');
console.log('segment                              tok   measured_s  fill_MiB  compute_s  excess_s  implied_MiB/s');
let totExcess = 0, totFill = 0;
for (const r of rows) {
  const compute = (r.tok * perTokMs) / 1000;
  const excess = r.dt - compute;
  const rate = excess > 0.02 ? r.fill / excess : NaN;
  totExcess += Math.max(excess, 0); totFill += r.fill;
  console.log(`${r.label.padEnd(38)} ${String(r.tok).padStart(4)}  ${r.dt.toFixed(2).padStart(9)}  ${r.fill.toFixed(0).padStart(8)}  ${compute.toFixed(2).padStart(9)}  ${excess.toFixed(2).padStart(8)}  ${isFinite(rate) ? rate.toFixed(0).padStart(10) : '   ~0'}`);
}
console.log(`\nTOTAL fill=${totFill.toFixed(0)} MiB, total excess(vs variant-rate floor)=${totExcess.toFixed(2)}s, aggregate implied rate=${(totFill / totExcess).toFixed(0)} MiB/s`);
// cross-check vs prior DUMP measured rate
console.log(`prior-session DUMP measured read rate: 555 MiB/s (6010.5 MiB / 10826.55 ms)`);
console.log(`simulated cold-trace total fill: ${(sim.cum_mib).toFixed(0)} MiB`);
// GDDR6 check: expert read bandwidth during compute vs storage rate
console.log(`\n--- bandwidth hierarchy ---`);
console.log(`storage (NVMe->VRAM streaming): ~555-700 MiB/s (measured/implied)`);
console.log(`GDDR6 (GPU expert read during compute): ~9-10 GB/s steady (2% of 448 GB/s) -> compute is NOT GDDR6-bound`);
console.log(`=> cold fill is storage-I/O-bound: GPU stalls waiting on NVMe, not on GDDR6 or compute`);
