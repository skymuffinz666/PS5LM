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

## Methodology notes

- Short (4-token) depth probes are noise-prone on this hardware: cold bursts swing 8–40 tok/s depending on expert-cache warmth. The fixed-filler depth-proper (cold + hot) was the decisive validator; adoption required passing both cold and hot gates vs the incumbent.
- Golden args + hashes preserved for rollback (local and on-console copies).

CSVs and the harness scripts (depth-proper, campaign drivers) available on request.
