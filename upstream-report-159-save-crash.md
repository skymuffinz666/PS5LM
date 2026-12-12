# Upstream bug report — deterministic state-save crash: QSA `compact_kpool` indexer cache serialized while `no_alloc` (Qwen4exp hybrid)

**Target:** `ggml-org/llama.cpp` — `llama_memory_hybrid_idx::state_write` / indexer KV state save.
Surfaced via the PS5LM fork PR #159 (sys-cache / `--sys-cache-dir` anchor save).
**Severity:** hard crash (`GGML_ASSERT`) — server dies mid-prefill, unrecoverable without restart.
**Root cause:** CONFIRMED (source trace + GGUF metadata).
**Reproducibility:** deterministic — identical save-stream offset on consecutive runs.

## Summary

On a **Qwen4exp hybrid model with QSA `compact_kpool` active**, the state serializer aborts:

```
ggml/src/ggml-backend.cpp:572: GGML_ASSERT(tensor->data != NULL && "tensor not allocated") failed
```

Line 572 is inside `ggml_backend_tensor_get` (the tensor **read** path).

**Root cause:** when `compact_kpool` is active, the indexer memory `mem_idx` is constructed with
`no_alloc = true` (metadata-only — its K/V tensors are created but **never allocated**, so
`tensor->data == NULL`). But `llama_memory_hybrid_idx::state_write` calls `mem_idx->state_write()`
**unconditionally** (the `mem_idx` *pointer* is null-checked; its *allocation* is not). The indexer KV
writer then reads the NULL K tensor via `io.write_tensor` -> `ggml_backend_tensor_get` -> assert.

## Why `compact_kpool` is active for this model (confirmed from the GGUF)

`compact_kpool` (src/llama-memory-hybrid-idx.cpp) requires
`indexer_kpool > 1 && indexer_kpool_row == 2 && indexer_kpool_by_order`.

- `indexer_kpool` is **computed from the GGUF `qwen4exp.attention.compress_ratios` array**
  (src/models/qwen4exp.cpp:67-76) — it is **not** a "kpool"-named GGUF key. The loader **throws** if the
  ratio is 1 or does not divide `indexer_top_k` ("QSA needs a compress ratio above 1 that divides the
  budget"), so a model that loads successfully has ratio 0 or >1.
- This model (`Qwen4-35B-A3B-UD-IQ2_XXS`, shard 1): `compress_ratios` = **11 of 41 layers with ratio 4**
  (the QSA dense-attention layers; the rest 0 = recurrent layers), `indexer.top_k` = **2048**.
  2048 % 4 == 0 and ratio != 1 -> loads with **`indexer_kpool = 4`**.
- `indexer_kpool_row = 2` and `indexer_kpool_by_order = true` are **hardcoded**
  (src/models/qwen4exp.cpp:83-84).
- => **`compact_kpool = TRUE`.**

## The crash chain

```
mem_idx = new llama_kv_cache(model, no_alloc || compact_kpool, ...)   // compact_kpool=TRUE -> no_alloc=TRUE
   -> mem_idx K/V tensors created (ggml_new_tensor_3d) but buffers NOT allocated -> tensor->data == NULL

llama_memory_hybrid_idx::state_write            (src/llama-memory-hybrid-idx.cpp:534)
   -> mem_attn->state_write  (KV)               OK — allocated
   -> mem_recr->state_write  (recurrent)        OK — allocated
   -> mem_idx->state_write   (indexer)          <-- NO compact_kpool / no_alloc guard
        -> llama_kv_cache::state_write -> state_write_data
           reads k_stream via io.write_tensor   (src/llama-kv-cache.cpp:2561 — no null/data guard)
           -> ggml_backend_tensor_get(k) with k->data == NULL
           -> GGML_ASSERT(tensor->data != NULL)  @ ggml/src/ggml-backend.cpp:572   *** CRASH ***
```

The K-write site (`llama-kv-cache.cpp:2561`) has **no null/data guard**, while the V-write (`:2588`)
does (`auto * v = ...; if (!v) continue;`). So the NULL K tensor is read first and asserts; a K guard
would have silently skipped it. The K asymmetry is a real latent defect but is the *mechanism*, not the
*cause* — the cause is serializing a `no_alloc` cache.

## Why it is deterministic and lands at a fixed offset

- `compact_kpool` is a property of the model GGUF (always TRUE here) -> `mem_idx` is always `no_alloc`
  -> **every** state save that reaches the indexer section crashes. The engine itself is healthy; the
  identical ~40k-token prefills in the depth benchmark ran clean many times. Only the save path dies.
- Save order is KV -> recr -> idx, so the crash lands at the start of the indexer section, after the
  KV+recurrent bytes. Two runs died at **exactly 396,361,728 bytes (378.0 MiB)** — the same prefix
  (fixed anchor boundary) yields the same KV+recr size, hence the identical offset. The save never
  completes; the boot scan skips the incomplete set (`system cache: 0 prefix state(s)`).

## Reproduction

1. Build with #159 sys-cache; run with `--sys-cache-dir <dir>` on this model.
2. Store a long prefix (>= 2048 tokens), then send a prompt sharing it. The anchor save arms
   (`system cache: will learn an anchor at N (lcp ...)`) and fires mid-prefill at the anchor boundary.
3. Server dies with the assert; `.seq.part` stalls at 396,361,728 B.

Observed (run 2): `.seq.part` seen growing (28,796,520 B, health 200) -> ~14 s later the server is dead
and `.seq.part` is at 396,361,728 B.

## Environment

- Model: `Qwen4-35B-A3B-UD-IQ2_XXS` (GGUF, 2 shards) — Qwen4exp architecture (hybrid recurrent + dense
  attention, PLE, QSA indexer).
- Runtime: llama-server on PS5 (Vulkan), `n_ctx_slot = 69632`, `n_slots = 1`, `kv_unified = false`.
- Flags: `--moe-stream`, `--moe-cache-mib`, `-fa`, `-ctk`, `-ctv`, `--spec-type ngram-mod`
  (+ `--spec-ngram-mod-n-max/-n-min`), `-ctxcp`, `-cram`, and (crashing arm) `--sys-cache-dir`.

## Also ruled out (thoroughness)

| Hypothesis | Why ruled out |
|---|---|
| MTP/Nextn draft tensor (`h_nextn_dev`) | `llama-context.cpp:1710` is null-guarded (`:1703`) and not in the save path; `blk.40.*` (incl. `blk.40.nextn.*`) all "unused -- ignoring" under ngram-mod. |
| Draft-context (`.dft.seq`) save | Crash file is the **target** `.seq.part`; no draft context is created under `ngram-mod`. |
| Empty-stream KV writes | `llama_kv_cache::state_write` skips streams with `cell_count == 0`. |
| Recurrent writer (R/PLE/S) | `r_l`/`p_l`/`s_l` are null-pointer-skipped; `rs_idx` ranges are assert-checked. |
| `compact_kpool` gate false (initial read) | **Wrong** — `indexer_kpool` comes from `compress_ratios` (=4), not a kpool key; gate is TRUE (see above). This is the actual cause. |

## Suggested fixes

- **Primary:** skip `mem_idx->state_write` / `state_read` when `compact_kpool` is active (or when
  `mem_idx` is `no_alloc`) — the indexer state lives in the compact pool, not the per-layer cache. Or
  persist the compact-pool state explicitly so restores are complete.
- **Harden:** mirror the V guard on the K write (`llama-kv-cache.cpp:2561`, `if (!k) continue;`) so a
  NULL/unallocated K tensor is skipped rather than asserted — safe regardless of root cause.
- **Guard the caller:** `server_sys_cache::save` / `save_sys_anchor` should treat a save failure as
  non-fatal (the `failed_anchor_saves` set already exists for permanent failures) instead of letting an
  assert kill the server — a cache save is an optimization and must not be fatal.

## Note for #161 (QSA NVMe KV)

`compact_kpool = TRUE` also means #161's NVMe-KV gate (`qsa_nvme_kv_requested`,
llama-memory-hybrid-idx.cpp:23) is **satisfiable** on this model: it additionally requires env
`LLAMA_QSA_NVME_KV` set, GPU offload, `!v_trans`, and `n_seq_max == 1` (prod is `n_slots=1`). With NVMe
KV on, the KV save throws "full KV snapshot is not supported when Tier-3 NVMe KV is active"
(llama-kv-cache.cpp:2346) before reaching the indexer section.

## Evidence

- GGUF shard 1: `qwen4exp.attention.compress_ratios` = ARRAY[41] of INT32 = `[0,0,0,4,0,0,0,4,...,4,4]`
  (11 layers = 4); `qwen4exp.attention.indexer.top_k` = 2048. Parsed directly from the file.
- `bench/llama-lever2-pass1window.log` — ends at the final prefill line
  (`prompt processing, n_tokens = 39511, progress = 0.99, t = 333.46 s`), no assert (assert is in app.log).
- `bench/app-lever2-pass1window.log:1177` — bare assert line, no backtrace.
- `bench/prod-llama-current.log` — prod boot log: `blk.40.*` (incl. `blk.40.nextn.*`) all
  `"unused tensor ... -- ignoring"`; `n_ctx_slot 69632`; `kv_unified 'false'`.
- Console: `/data/PS5LM/syscache/sys_fb30173233e0d181_199965f3892f53fe.seq.part` = 396,361,728 B (stale,
  identical on both runs).