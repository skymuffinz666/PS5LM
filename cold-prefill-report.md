# Cold-prefill investigation — what dominates the slow first turn (k1 prod, 2026-12-12)

**Scope.** Measurement-only on the live device. k1 prod eboot `f308a502…`, args/eboot/KV/weights unchanged.
The only boot change was adding `LLAMA_MOE_CACHE_TRACE=/data/PS5LM/scratch/moe-cold-trace.bin` to env.txt
(reverted after). Disk-cache persistence untouched. Fresh-hot and sustained-decode are kept separate from
prefill; nothing here touches the decode path.

**Fixed prompt.** Deterministic 4,043-token prompt (4,000-word prefix, stride 7919, + system/user template)
— the same construction that reproduces the slow first turn (first ubatch ~7 s vs ~1.3 s warm). One fixed
prompt, cold then replayed.

---

## 1. Measurements

### Cold (first request after boot, streaming → true TTFT)
| session | TTFT | prompt_ms | prefill tok/s (overall) | gen |
|---|---|---|---|---|
| trace boot (task 16) | **17.608 s** | 17603.2 | **229.67** | 2 tok / 105 ms |
| prior session (no trace) | 17.095 s | 17091.5 | 236.55 | 2 tok / 110 ms |

Reproducible (~17.1–17.6 s). Per-ubatch curve (trace boot, cumulative seconds):
`512@7.01, 1024@8.36, 1536@9.80, 2048@11.22, 2560@12.48, 3072@13.77, 3531@14.95, 4025@16.24, 4039@17.17`
→ deltas **7.01, 1.35, 1.44, 1.42, 1.26, 1.29, 1.18, 1.29, 0.93 s**. graph reallocs 7/0. The first ubatch
alone is ~40 % of the cold wall.

### Controls (same prompt / same size)
- **RAM prefix-cache replay** (identical prompt, slot KV warm via LCP `f_sim_best=1.000`): **67 ms**,
  `cache_n=4039`, `prompt_n=4`, 59.7 tok/s. Confirms the KV prefix cache eliminates re-prefill entirely.
- **Full re-prefill with warm MoE cache** (front-perturbed "zebra" variant, `cache_n=0` KV, MoE experts
  already cached from the cold run): **8.664 s / 4045 tok = 466.86 tok/s**; steady ~**1.85–1.91 ms/tok**.
  This is the **compute floor** (no expert streaming).

**Cold tax = 17.6 − 8.66 ≈ 8.9 s** over the warm-MoE full-prefill floor.

---

## 2. Trace simulation (the mechanism)

The MCT1 trace (5,046,272 B, 420 records) was captured with the production cache policy. Replaying it
through a faithful re-implementation of `llama_moe_cache::plan()` (classified LRU, 12 classes; CRF half-life
1024; `prefill_protect`; transient recycling; `victim()` age/2^class; `cpu_share=0` because `--moe-stream`
forces it; `n_zero=0`):

**Geometry (from the trace header).** n_layer=41 (blk.40 is the unused nextn/MTP layer → 40 effective MoE
layers), n_expert=256/layer, n_expert_used=8, 3 cache groups:
- g0 layers 0–23, 843,776 B/expert; g1 layers 24–31, 942,080 B/expert; g2 layers 32–39, 1,073,152 B/expert.
- Full expert payload (256 × 40 layers) = **8,880 MiB**.

**Cache size (reproduced from the ctor budget formula, `--moe-cache-mib 7168`).** Budget split by host_bytes
→ n_slots **4958 + 1652 + 1652 = 8262 slots = 80.7 % coverage = 7165 MiB**.

**Routing is concentrated — the cache does NOT thrash.** ~120 distinct experts/layer per 512-ubatch (not 256);
~165/layer across the whole prompt. Working set ≈ **64 % of experts ≈ 5.7 GiB**, which **fits** the 7165 MiB
cache. The cache never fills (6,625 fills < 8,262 slots) → **zero evictions**, `prefill_protect` never engages.
This is a one-time fill cost, not steady-state thrash.

**Simulated file-read (fill) volume per sweep:**
`s0=447, s1=204, s2=3517, s3=419, s4=183, s5=183, s6=232, s7=212, s8=111, s9=97, s10=114 MiB`
(s0/s1 = two 2-token pre-lookups; s2 = first 512-ubatch; s10 = 14-tok tail, **truncated at il 28** so
undercounted). **Total cold fill = 5,719 MiB**, of which the first window (s0+s1+s2) = **4,168 MiB**.

---

## 3. Attribution

Applying the warm-MoE compute floor (1.908 ms/tok) to each cold segment and comparing to the simulated fill:

| segment | tok | measured s | fill MiB | compute s | excess s | implied MiB/s |
|---|---|---|---|---|---|---|
| s0+s1+s2 (pre-first-progress) | 516 | 7.01 | 4168 | 0.98 | 6.03 | 692 |
| sweep 3 | 512 | 1.35 | 419 | 0.98 | 0.37 | 1124 |
| sweep 4 | 512 | 1.44 | 183 | 0.98 | 0.46 | 395 |
| sweep 5 | 512 | 1.42 | 183 | 0.98 | 0.44 | 413 |
| sweep 6 | 512 | 1.26 | 232 | 0.98 | 0.28 | 820 |
| sweep 7 | 512 | 1.29 | 212 | 0.98 | 0.31 | 678 |
| sweep 8 | 459 | 1.18 | 111 | 0.88 | 0.30 | 365 |
| sweep 9 | 494 | 1.29 | 97 | 0.94 | 0.35 | 279 |
| sweep 10 (tail, partial) | 14 | 0.93 | 114 | 0.03 | 0.90 | 126 |

**Aggregate: 5,719 MiB / 9.46 s excess = 605 MiB/s.** The prior-session moe-stats DUMP **measured** the
storage read rate directly at **555 MiB/s** (6010.5 MiB / 10826.55 ms) — agreement within 9 %. Per-ubatch
implied rates are noisy (126–1124) because the compute-floor constant and first-touch inflate individual
segments, but the **aggregate is robust and matches the independent measurement**.

### Bandwidth hierarchy — why this is storage-I/O, not GDDR6, not compute
- **Storage (NVMe → VRAM expert streaming): ~0.55–0.6 GB/s** ← the bottleneck.
- **GDDR6 (GPU expert reads during compute): ~3–10 GB/s**, ≪ 448 GB/s peak (≤ 2 %) → **not GDDR6-bound**.
- **Compute floor: ~7.5 s** for 4043 tok ≪ 17.6 s cold → **not compute-bound**.

The cold-specific ~9–10 s is the GPU **starved waiting on the NVMe feed** of ~5.7 GiB of expert weights that
must stream from disk on the first turn (the `--moe-stream` design leaves experts on disk; the VRAM cache is
filled on demand). Once filled, the same prompt replays at the compute floor.

### Accounting for overlap (GPU execution vs idle gaps vs CPU fence waits)
The aggregate excess ≈ fill/rate (not ≈ 0) shows the reads are **largely serialized with compute**, i.e. the
GPU is idle/starved during the NVMe feeds rather than the I/O being hidden. The prior DUMP profile corroborates
(`t_read=10.8 s`, `t_copy=13.7 s`, `t_gap=16.4 s`, overlapping; "in copy 8.7 ms each, between copies 14.5 ms"):
the cold window is read→copy-into-VRAM→gap serialization. **A long fence/driver wait here is the CPU blocked on
the read, not the GPU busy** — but k1 cannot cleanly separate "GPU idle" from "CPU fence wait" (see gaps).
Shadow-router prefetch (`shadow_k=2`) is **decode-only** (single-token lookups); prefill ubatches get no
prefetch pipelining, which is why the first-turn reads are exposed.

---

## 4. What could NOT be measured (honest gaps)

1. **Per-read rate in this session.** k1 has no moe profiler exposed; `log_stats()` runs only in `~impl()`,
   which `quit_now()`'s `_Exit(0)` skips. The 605 MiB/s is **implied**; the 555 MiB/s is from a prior
   moe-stats-patched build. Not directly measured on k1 for this prompt.
2. **GPU-idle vs CPU-fence-wait separation.** `[ps5-driver-cycles] phase=N` counters are nested (0⊃2⊃4,
   ~60 G cycles each over the cold window ≈ 100 % of wall inside driver calls) with semantics only in the
   prebuilt `libps5_opengl_core33.a`. No GPU timeline → cannot split "GPU starved" from "CPU blocked."
3. **Clock behavior.** Sensors dead (`t -1000`, `cpu hz 0`) → no GPU/CPU clock telemetry; a clock ramp
   contributing to the 7.01 s first-ubatch excess cannot be ruled out.
4. **ctor log silence.** The moe-cache `LLAMA_LOG_INFO` ctor lines (cache size, n_slots, cpu_share, APR
   overlap, shadow config) are absent from **both** app.log and llama.log despite verbosity=3. n_slots /
   cpu_share / shadow were reproduced from source + the trace header, not read from logs.
5. **Identity of the two 2-token pre-lookups (s0/s1, 651 MiB).** No warmup completion request appears in the
   logs (task 16 is the first slot task); they are either a boot-internal forward or the server's initial
   template chunking. Either way ~651 MiB / ~1.1 s adjacent to the cold window.
6. **Trace truncation.** The 14-tok tail sweep is cut at il 28 (il 29–39 lost to `_Exit` buffering) → its
   fill is undercounted; the warm-replay records are lost entirely.
7. **Per-ubatch read/compute overlap.** No profiler on k1; the noisy per-segment rates prevent a clean
   overlap fraction (the aggregate serialization conclusion stands).

---

## 5. Single next experiment most likely to confirm it

**A stats-capturing build of k1** (measurement artifact; production stays k1): make the MoE cache flush the
trace buffer and emit `log_stats()` (hits / misses / read-MiB / `t_read` / `t_copy`) **before `_Exit`** — or
handle the quit file gracefully so `~impl()` runs — then re-run the fixed cold prompt. This converts the
**implied** 605 MiB/s into a **directly measured** `t_read` and read-MiB for this exact prompt, cleanly
attributing the cold wait and closing gaps #1 and #7. Expected confirmation: `t_read` ≈ 9–10 s ≈ the cold tax,
read-MiB ≈ 5.7 GiB, hit-rate ≈ the simulated one-time-fill pattern.

*No-rebuild alternative:* boot with a reduced `--moe-cache-mib` (e.g. 4096) to force thrashing of the 5.7 GiB
working set; the cold-TTFT delta vs the 7168 baseline isolates the I/O fraction. Weaker (changes args + pool
headroom) but needs no build.

---

## Artifacts
- `bench/moe-cold-trace.bin` (MCT1, 5,046,272 B), `bench/moe-trace-sim.json` (per-sweep sim)
- `bench/cold-prefill-k1-2026-12-12T05-42-26.{json,logdiff.txt}` (trace-boot cold+warm)
- `bench/cold-prefill-k1-2026-12-12T05-31-16.{json,logdiff.txt}` (prior-session cold+warm)
- `bench/cold-prefill-trace-session-llama.log` (trace-boot llama.log)
- `bench/moe-stats2-capture.txt` (prior DUMP: 555 MiB/s, prof breakdown)
- scripts: `sim-moetrace.js`, `attrib-cold.js`, `fetch-moe-trace.js`, `diag-trace-*.js`
