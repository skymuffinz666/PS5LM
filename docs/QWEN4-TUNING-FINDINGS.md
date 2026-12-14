# Qwen4-35B-A3B UD-IQ2_XXS on PS5 — tuning campaign findings

Environment: PS5 Slim, FW 13.00 (jailbreak), PS5LM v0.11.1, 12.19 GiB pool.
Model: `Qwen4-35B-A3B-abliterated-P3-LoRA-r2` UD-IQ2_XXS, split GGUF (11.88 + 11.52 GB) under `/data/PS5LM/models/`, mmproj F16 for vision.

Production server args at time of writing:

```
-m <split gguf> --mmproj <mmproj> -ngl 999 -fit off -lm none -lzm off
--moe-stream --moe-cache-mib 6656 -c 131072 -fa on -ctk q8_0 -ctv q4_0
-b 256 -ub 128 --spec-type ngram-mod --spec-ngram-mod-n-max 128 --spec-ngram-mod-n-min 24
-np 1 -ctxcp 1 -cram 0
env: LLAMA_COMPACT_KPOOL=1
```

> **Note:** the block above is the campaign-era baseline (§1–§8). **Current live production args are §9's** — same config with `-c 98304 --moe-cache-mib 7168` (verified against the running server, see §9's live-verification note).

Workload: OpenCode agent loop, 78–85k context across turns, `n_predict 8192`, temp 1.0.

Harness: shallow prose/code prompts (2 warmups + measured run, 256 tok); ~2.5k-token prefill probe; **depth-proper** — shared ~227k-char filler (~40k tokens) + 512-token essay, one request; `cold` sample = full fill, `hot` sample = prefix-cache-hit repeat. All numbers tok/s.

## Summary

| config | prose | code | prefill 2.5k | depth cold | depth hot | pool free @ready |
|---|---|---|---|---|---|---|
| stock args ("golden") | 27.5 | 57.6 | ~67 | 22.0 | 29.1 | ~1.10 GiB |
| **+ ngram tuning (adopted)** | **33.5 (+22%)** | **66.4 (+15%)** | 66.1 | **25.4 (+15%)** | 29.3 | ~1.10 GiB |
| + KV K-cache q4_0 (rejected) | 36.6 | 71.1 | 65.3 | 22.1 | 27.3 | 1.37 GiB |

Post-campaign addendum: upstream's new `--cache-disk` SSD prompt cache (`e27c4d0`, patch 0020) was tested on a fresh build and **crashes the server** with this model — rejected, see §8.

## 1. ngram-mod speculative tuning — adopted (biggest win)

`--spec-ngram-mod-n-min 24 --spec-ngram-mod-n-max 128` (vs defaults) alone:

- prose 27.5 → 33.5 (+22%), code 57.6 → 66.4 (+15%)
- depth-proper @40k: cold 22.0 → 25.4 (+15%), hot parity (29.1 → 29.3)
- acceptance: prose 48.4%, code ~80–86%; regression battery + tool-calls + vision all pass
- single-knob results: `n-min 24` alone gave prose 35.0; `n-max 128` alone gave code 71.7; `--spec-ngram-mod-n-match 16` was within noise and excluded. The combination was validated head-to-head against stock at depth (cold+hot) before adoption.

## 2. KV K-cache q4_0 — rejected for agent workloads

`-ctk q8_0 → q4_0` (upstream bench configs use q4_0):

- shallow decode improves: prose +9% (36.6), code +7% (71.1); pool headroom grows 1.10 → 1.37 GiB
- **but depth decode regresses**: cold 25.4 → 22.1 (−13%), hot 29.3 → 27.3 (−7%) — i.e. worse than stock at the 78–85k depths this workload actually runs at
- 40k cold prefill: 87.5 (vs 64.4 combo / 88.4 stock — see §7)
- quality gate passed: 80k-token needle-in-haystack (needle at the ~40k mark, prompt_n=79,969) recalled the code exactly — rejection is purely the depth-decode regression, not recall quality

Net: a prefill/short-context win that costs deep-context decode. Rejected; stock args kept.

## 3. Env-knob sweep — 9 challengers, all flat (negative result)

Each variant booted, telemetry-verified (e.g. `shadow-live` K reflected in logs), benched against base 27.5 / 57.6 / 67.1:

| variant | env | prose | code | prefill |
|---|---|---|---|---|
| pfk2 | `LLAMA_APR_PREFETCH_K=2` | 27.4 | 56.5 | 66.4 |
| sk2k2 | `LLAMA_APR_SHADOW_K2=2` | 27.5 | 57.4 | 67.1 |
| pfpk24 | `LLAMA_APR_PF_PREFILL_K=24` | 27.6 | 57.3 | 65.8 |
| pfpk32 | `LLAMA_APR_PF_PREFILL_K=32` | 27.5 | 56.1 | 67.3 |
| crf256 | `LLAMA_MOE_CRF_HALF_LIFE=256` | 27.6 | 57.4 | 65.5 |
| crf2048 | `LLAMA_MOE_CRF_HALF_LIFE=2048` | 27.4 | 56.2 | 65.6 |
| sk4 | `LLAMA_APR_SHADOW_K=4` | 27.3 | 57.3 | 66.3 |
| sk8 | `LLAMA_APR_SHADOW_K=8` | 27.4 | 57.8 | 66.0 |
| staging64 | `LLAMA_MOE_STREAM_STAGING_KIB=65536` | 27.5 | 57.2 | 66.7 |

Zero crashes, zero contention. Noise band ≈ ±0.3 prose / ±1.7 code / ±0.9 prefill. The MoE-cache policy, shadow-router depth, APR prefetcher, and staging knobs all sit at the hardware edge already — defaults are fine.

## 4. MTP built-in draft — 2.4× slower, rejected (negative result)

Same-session A/B with the MTP draft head enabled: prose 14.2 vs 34.6, code 23.3 vs 57.4 (−59% both). The draft's ~858 MiB expert bank also forces `--moe-cache-mib` 6656 → 4096. Patch `0043-qwen4exp-mtp-compact-kpool` makes the compact-kpool path work; the economics still say no on this hardware/quant.

## 5. `--moe-cache-cpu-share` is dead under `--moe-stream`

`llama-moe-cache.cpp:593-596` — the CPU-share branch is unreachable when streaming. Worth a doc note or an assert.

## 6. APR hardware DMA: toggle is a no-op + a logging anomaly (open questions)

A/B with `LLAMA_APR_DISABLE=1` (forces pread fallback): prose 33.6 vs 33.5, code 68.1 vs 66.4, prefill 66.7 vs 66 — **no measurable change**. So whatever the APR engine does on this setup, toggling it does not affect throughput.

While chasing that, a logging anomaly showed up that I can't explain from the outside:

- In complete boot logs (`llama.log`, verbosity 3, INFO enabled — `srv`/`cmn`/`slot` INFO lines and `llama-model-loader`/`mtmd`/`llama_moe_cache` WARN lines are all present), there is **not a single line from `llama-model.cpp`**: no `print_info`, no `load_tensors` output, no `"... left on disk: the MoE cache reads the experts it misses from the file"` stream summary, and none of the `PS5 APR ...` lines (`active` / `unavailable` / `disabled` / DirectMemory-alloc-failed) — even though every exit path of `ps5_apr_engine::init()` logs.
- The deployed `eboot.bin` (sha256 `90b77d12...`, matching the build log) verifiably contains all those strings.
- Corroborating telemetry: `apr_pf_hit_pct` is empty in `/metrics`-derived stats across all 11 campaign variants (the L-1→L prefetcher is gated on `has_apr()` and never appears to run), and `shadow-live` is unconditional telemetry (the `telemetry-only` mode exists in code), so it is *not* evidence APR is active.
- I.e. with `--moe-stream` on and the server serving fine, it looks like `llama_model_base::load_tensors`' stream/APR section either never executes or never logs.

Questions for upstream:

1. Why are there no `llama-model.cpp` INFO lines in `llama.log` under this configuration? (Log routing, or a load path that bypasses the generic section?)
2. Does `sceKernelAprResolveFilepathsToIds` resolve files under `/data/` at all, or only PPR-mounted (`/app0/`) package files? If the latter, plain-GGUF deployments never get DMA, and `LLAMA_APR_DISABLE` correctly changes nothing.
3. Is the documented ~84 tok/s prefill (APR-TURBO.md, PPR-mounted model) dependent on that packaging? Our plain split GGUFs sit at 65–67 (2.5k probe) with one 64–88 spread at 40k (next point).

## 7. Observation: 40k cold-prefill spread (n=1 each)

Same harness, same filler: stock 88.4 / ngram-tuned 64.4 / +q4_0-K 87.5, while the 2.5k probe is flat (~66–67) for all three. Either an ngram-mod × long-fill interaction or ambient variance — flagging it because it's larger than the shallow-probe noise band. n=1 per config; not acted on.

## 8. Addendum: `--cache-disk` SSD prompt cache — crashes the server, do not enable

> **Root-cause update (upstream, [issue #158](https://github.com/cobanov/PS5LM/issues/158) comment by Banan412, Dec 8 2026):** not a `--cache-disk` (0020) bug and not the recurrent-state theory below — it's the compact-KQSA indexer bug tracked in #155, originating in `0042-ps5-apr-turbo.patch`. With `LLAMA_COMPACT_KPOOL=1`, `mem_idx` is allocated metadata-only (`no_alloc || compact_kpool` → `tensor->data == NULL`; real indexer keys live in `compact_raw_k[]` / `compact_pool_k[]`), and `llama_memory_hybrid_idx::state_write()` was never updated for compact_kpool — so **any** sequence state save asserts on the first `mem_idx` tensor. `--cache-disk` only made the save path execute. Workaround on main: `LLAMA_COMPACT_KPOOL=0` (≈ +270 MiB VRAM at 96k; verified in #155). Proper fix: draft PR #157 (serialize `mem_idx` metadata + compact arrays with compact_kpool kept enabled). The log-visibility ask is addressed in upstream's #134/#135 (`SRV_WRN`/`SRV_ERR` for save/load/integrity failures).

Tested 2026-12-08 on a build of upstream main `95dc512` (includes the `--cache-disk` spillover, `e27c4d0` / patch 0020; eboot sha256 `3d05b979...`). Production combo args plus `--cache-disk /data/PS5LM/cache/prompts --cache-disk-mib 16384`. Disk: 262 GB free — budget was not a factor.

What happened, in order:

- Boot, model load (30 s), and a 27-token chat all worked. The app created the cache dir; the server accepted both new flags.
- The first **idle-slot state save** — server-side `task -1`, slot holding 34 tokens from the chat, no request in flight — killed the server:
  `ggml/src/ggml-backend.cpp:572: GGML_ASSERT(tensor->data != NULL && "tensor not allocated") failed`
- Evidence chain in `app.log`: `prompt-cache: writing through ftpsrv on 2123` (the disk-only save path engaging; with `-cram 0` + `--cache-disk` the prompt cache runs disk-only by design) → assert → process death. A partial 56 MiB `ps5lm_ckpt_1.seq.part` was left behind in the cache dir — the atomic-rename writer never completed.
- The save sizes are telling: ~56–63 MiB for a 34-token state (the boot log also shows a 63.094 MiB context-checkpoint erase at 13 tokens). That smells like a large fixed-size state component — consistent with this model family's recurrent state. Upstream `dc46c95` (same day) fixed a recurrent-state rewind failure in `seq_rm`; the state-save path may be reading tensors that are never allocated for this architecture. Hypothesis only — root-causing is left to upstream.
- A following 40k-token request got `socket hang up`: the server was already dead from the idle save. No active request was involved in the crash.
- Rollback: v0.11.1 eboot (sha256 `90b77d12...`) + combo args restored, verified healthy (smoke chat OK); stale `.part` deleted.

Secondary ops bug hit during recovery (crash-recovery flow): creating the `quit` file while the app is **already dead** leaves it unconsumed — the next `launch-elf` starts the app, which reads the stale quit file and immediately ends itself (`quit requested` logged seconds after `load_model` begins). Crash recovery must remove a stale `quit` before launching.

## 9. Addendum round 2: `-c 98304` + `--moe-cache-mib 7168` — adopted (live production)

Post-campaign hardware-optimization round (2026-12-08), same depth-proper methodology and gates as §1's adoption (speed ≥ baseline −1.0 on cold and hot; headroom floor 0.75 GiB pool free @ready).

**Step 1 — context cut** `-c 131072 → 98304` (workload peaks ~85k): pool free @ready 1.04–1.10 → **1.31 GiB**. Depth effect: cold 25.3 (vs 25.4 — noise), hot 28.3 (vs 29.3 — borderline −1.0; mechanistically the cap shouldn't touch decode at fixed 40k depth, likely variance). A full 77k-context agent turn ran cleanly on the smaller context.

**Step 2 — expert-cache bump** `--moe-cache-mib 6656 → 7168` (+512 MiB; free @ready → **0.81 GiB**, above floor):

| run | cold decode | hot decode | cold-sample wall | prefill rate |
|---|---|---|---|---|
| baseline @6656 | 25.3 | 28.3 | 710 s | ~59–64 tok/s |
| 7168 run 1 | 25.6 | **31.2** | 453 s | ~91 tok/s |
| 7168 confirm | **27.9** | 30.1 | 498 s | 83.5 tok/s |

Reproducible across two runs: hot +1.8–2.9 over baseline (beating the previous best 29.3), cold +0.3–2.6, and **prefill 30–36% faster** — the 6656 MiB cache appears to thrash on deep prefills (working set just over capacity) while 7168 fits it. Both runs passed every gate; essay heads identical across all runs (quality intact). **Adopted.**

**7680 considered, not taken**: projects ~0.31 GiB free @ready — below the 0.75 floor, untested against 77k turns + 63 MiB checkpoint churn; the cliff effect (the actual win) is already captured, so further bumps likely buy little. Retest only with explicit risk acceptance.

Current production args: the §header config with `-c 98304 --moe-cache-mib 7168` (everything else unchanged, incl. `LLAMA_COMPACT_KPOOL=1`). Rollback copies: console `app-args.combo-nocd.txt` (131k combo @6656) and `app-args.golden-rollback.txt` (stock); local `qwen4-app-args.{combo,c98k,moe7168}.txt`.

**Live verification (probe 2026-12-08/09 UTC)** — running server matches this config exactly:

- `/health` → `{"status":"ok"}`; console `eboot.bin` = 108,792,506 B (the v0.11.1 artifact).
- `app-args.txt` readback identical to the config above: `--moe-cache-mib 7168`, `-c 98304`, ngram-mod 24/128, `-ctxcp 1 -cram 0`, **no `--cache-disk` flags** (§8 correctly rolled back). `env.txt` = `LLAMA_COMPACT_KPOOL=1`.
- `/props`: `n_ctx 98304`, model `IQ2_XXS - 2.0625 bpw` split GGUF, vision+video modalities on (mmproj loaded), build `b12641-d2bceda3d` — matches the pinned llama.cpp `d2bceda3d` in the repo clone.
- `/metrics`: ngram-mod speculation confirmed live — draft positions through 127 (⇒ `--spec-ngram-mod-n-max 128` in effect); 15,568 drafts / 3,014 accepted / 145 verify steps cumulative since boot. Prefix cache reuse working: 1.12M cached vs 443k uncached prompt tokens. `n_tokens_max 82,941` — consistent with the 78–85k agent workload.
- Probe artifacts: `remote-args-current.txt`, `env-readback.txt`, `props-probe-now.json`, `metrics-probe-now.json`. (`llama.log` is too large for the ftpsrv `/api/text` endpoint — "text file is too large"; log-line verification isn't possible remotely, metrics/props were used instead.)

## 10. Addendum round 3: `-ub 256` / ngram n-max 192 / combo — same-session A/B sprint (2026-12-08/09)

Post-§9 optimization sweep against the live production config, same methodology
(shallow prose/code screening + depth-proper cold/hot as decisive validator + headroom
floor 0.75 GiB + regression battery), all in one session with a same-session baseline
re-run. Driver: `sprint-ub-nmax.js` → `sprint-ub-nmax-results.csv`; boot logs and
per-variant JSON in `variant-logs/sprint-*`.

| metric | base-rerun | `-ub 256` | n-max 192 | combo |
|---|---|---|---|---|
| pool free @ready (GiB) | 0.81 | 0.80 | 0.81 | **0.73 — below floor** |
| prose (shallow, 256 tok) | 33.4 | 27.0 (−19%) | 28.4 (−15%) | 23.7 (−29%) |
| code (shallow) | 90.7 | 80.0 (−12%) | 96.9 (+7%) | 103.4 (+14%) |
| prefill 2.5k | 71.7 | 74.9 (+4.5%) | 69.5 | 75.4 |
| depth cold @40k | 27.9 | 28.1 | 28.1 | 28.3 |
| depth hot @40k | 30.2 | **31.5 (+1.3)** | 30.2 (0) | **33.3 (+3.1)** |
| prefill 40k (cold) | 78.1 | **86.0 (+10%)** | 78.1 (0) | **86.4 (+11%)** |
| spec acceptance prose/code | 35.2/80.3% | **16.3**/80.3% | 24.9/**86.1%** | **12.5**/86.1% |

Findings:

- **combo rejected on the floor alone** (0.73 < 0.75 GiB — same rule that declined
  `--moe-cache-mib 7680` in §9), before even weighing prose −29%.
- **n-max 192 rejected**: trades prose for code-echo (acceptance C 80.3→86.1, prose
  35.2→24.9), depth and prefill flat. The agent workload is prose/tool-call dominated.
- **`-ub 256` is genuinely split**: passes the decisive validators (depth cold +0.2 /
  hot +1.3, headroom 0.80, clean boots) and wins prefill (+10% at 40k — it matches the
  upstream Fleet default from merged #132), but regresses shallow prose −19% with prose
  acceptance halved (35.2→16.3%) — mechanism unexplained, and the regression reproduces
  in combo. Note the workload generates at 78–85k depth, where ub256 is neutral-to-positive;
  the shallow regression would only bite short-context bursts (e.g. first turn of a
  conversation).
- Per the §9 two-run precedent, a confirmation run (`confirm-ub256.js`) re-benches ub256
  and runs the regression battery directly on it (the sprint's gap): gates = depth cold
  ≥ 26.9, hot ≥ 29.2, headroom ≥ 0.75, regression passed. Outcome: **PENDING** — see §10.1.
- Final state after the sprint: production args restored + readback-verified, regression
  passed (391/tools/vision), pool free @ready 0.81 GiB.

### 10.1 Confirmation outcome — ub256 ADOPTED (live production)

`confirm-ub256.js` → `variant-logs/confirm-ub256.json`. All pre-registered gates passed:

| gate | threshold | confirm | sprint | base |
|---|---|---|---|---|
| depth cold | ≥ 26.9 | 28.0 ✓ | 28.1 | 27.9 |
| depth hot | ≥ 29.2 | 30.6 ✓ | 31.5 | 30.2 |
| headroom @ready | ≥ 0.75 GiB | 0.80 ✓ | 0.80 | 0.81 |
| regression ON ub256 | pass | **passed** (391/tools/vision) | — | passed |

Reproduced across two runs: **prefill 40k 86.0/86.6 vs 78.1 (+10–11%) — the solid win**;
depth hot +0.4–1.3 (weak but non-negative both runs); depth cold flat. Shallow prose 27.0
reproduced exactly — the −19% cost is real and accepted as a documented trade: the agent
workload generates at 78–85k depth where ub256 is neutral-to-positive, and `-ub 256`
matches the upstream Fleet default (merged #132). The unexplained prose-acceptance drop
(35.2→16.3%) stays an open question for upstream.

**Adopted state:** production args = §9 config with `-ub 128 → 256` (canonical local
`qwen4-app-args.ub256.txt`; console rollback copies `app-args.pre-ub256.txt` and
`app-args.prod-98k-moe7168.txt`; local rollback `qwen4-app-args.moe7168.txt`;
`deploy-v0.11.1/` eboot set untouched). Post-adoption readback verified byte-identical.

## 11. Addendum round 4: #159 system-prefix cache test build — massive TTFT/prefill win, cold-decode regression, gate-failed → rolled back (2026-12-09)

Field test of draft PR [#159](https://github.com/cobanov/PS5LM/pull/159) (system/tools
prefix cache across conversations & restarts, patches 0095–0098, edemir206,
`fix/system-prompt-cache` @ `8182ee8`) on top of the adopted ub256 production config.
Build: main `95dc512` + stack 0001–0043 + 0095–0098; eboot 108,937,328 B,
sha256 `dbeb6278e94c...` (staged: `deploy-159/eboot.bin`). Patches applied cleanly;
one build-system lesson: manually pre-applying patches invalidates
`apply-patches.sh`'s state stamp and breaks later reverse-checks — drop files into
`patches/` and let the build apply them.

**The win (bench-159.js, ~5.9k-token shared system prefix, OpenCode pattern):**

| | conversation A (first) | conversation B (new, same prefix) | C (repeat) |
|---|---|---|---|
| v0.11.1 (before) | 55.5 s TTFT, full prefill | **35.4 s TTFT, `cached=0` — full re-prefill** | 35.6 s |
| #159 build (after) | 60.2 s | **0.28 s TTFT, `cached=5919`, `prompt_n=13`** | 0.26 s |

126× faster new-conversation TTFT; for OpenCode's real ~9.3k prefix the before-cost
scales to ~55 s. First-conversation cost unchanged.

**Depth-proper (two runs, incl. a clean post-restart run):**

| metric | ub256 baseline | #159 run 1 | #159 run 2 | verdict |
|---|---|---|---|---|
| depth cold decode | 28.0/28.1 | 24.7 | 23.7 | **−14%, reproduced — GATE FAIL (≥26.9)** |
| depth hot decode | 30.6/31.5 | 29.8 | 31.3 | neutral ✓ |
| cold prefill 40k | 86.0/86.6 | 101.3 | 107.2 | **+17–24%, reproduced win** |
| pool free @ready | 0.80 | 0.80 | — | unchanged ✓ |

Regression battery ON the #159 build: passed (391/tools/vision). Boots clean.

**Isolation & open questions:** no sys-cache snapshot exists on disk after any of the
runs (`cache/prompts` empty, no sys-cache dir; patch logs are SRV_TRC-hidden), so the
cold-decode cost is inherent to the build, not a snapshot-load side effect — and the
0096 cross-restart persistence is unverified (no snapshot observed being written;
possibly needs `--sys-cache-dir`, which the PR adds as a flag). Mechanism hypothesis
(not root-caused from outside): 0095 pins a checkpoint at the first-user boundary of
every request; with `-ctxcp 1` each checkpoint costs a recurrent-state readback
(~63 MiB here), and the pinned state may contend with the fill/decode path.

**Verdict: gate-failed → rolled back** to v0.11.1 eboot + ub256 args (healthy,
readback-verified). Consistent with §2 precedent (prefill win bought with deep-decode
regression = reject). The #159 eboot stays staged for retest; field data (TTFT win +
cold-decode regression + persistence gap) prepared as an upstream comment on #159.
Adoption-anyway remains a user decision: the agent workload's steady state is the hot
path (neutral) and this build makes full cold fills rarer — but the pre-registered
gate says no, and it's a draft-PR build.

## Methodology notes

- Short (4-token) depth probes are noise-prone on this hardware: cold bursts swing 8–40 tok/s depending on expert-cache warmth. The fixed-filler depth-proper (cold + hot) was the decisive validator; adoption required passing both cold and hot gates vs the incumbent.
- Golden args + hashes preserved for rollback (local and on-console copies).

CSVs and the harness scripts (depth-proper, campaign drivers) available on request.
