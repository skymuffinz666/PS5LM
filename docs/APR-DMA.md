# APR hardware DMA on PS5LM - discovery record

Status: PROVEN, CONFIRMED AND ADOPTED as production on the lab console
(firmware 13.00, kstuff-ng 1.04, 192.168.1.44) on 2026-12-12. Full
inference gate passed; the pre-registered paired confirmation confirmed the
win: G1 15630.5 ms vs APR 9880.5 ms cold-TTFT averages, delta -5750 ms
(criterion -100 ms), drift ruled out (`../bench/paired-apr-model.json`).
Production is now PPSA99581 (Huihui Qwen4-35B-A3B Abliterated, UD-IQ2_XXS).
PPSA99580 and the loose G1 weights were retired on 2026-12-13 UTC.
Session history: `upstream-watch.md` (ASCII).
Workflow commands: `../ops/apr-ppr/README.md`.

## What was unlocked

A hardware DMA read path for PPR package-registered files, via the kernel
AMPR service (`libSceAmpr` + `sceKernelApr*` ABI). Files installed as
package content resolve to small integer IDs and can be read directly into
caller-supplied direct memory with bounded DMA, bypassing the normal VFS/PFS
read stack.

Measured impact on Qwen4-35B-A3B UD-IQ2_XXS (same binary lineage, same
arguments, same model bytes - only the storage path differs: packaged /app0
via APR vs /data via pread):

| Metric            | G1 baseline | APR candidate | Factor |
|-------------------|-------------|---------------|--------|
| Prefill (2.5k)    | 89.2 tok/s  | 456.5 tok/s   | 5.1x   |
| Cold screen       | 26.8 tok/s  | 41 tok/s      | 1.53x  |
| Hot screen        | 31.5 tok/s  | 36.6 tok/s    | 1.16x  |
| Warm avg          | 35.5 tok/s  | 41.5 tok/s    | 1.17x  |
| Cold TTFT (4043)  | 15685 ms    | 9843 ms       | 1.59x  |

Microbenchmark (16 MiB warmed fixture, byte-verified): 16 x 256 KiB scattered
batch, APR+copy median 1670 us vs four-worker pread 7603.5 us (4.55x, 16/16
wins). Single 256 KiB read: 382 vs 342.5 us median, 8/16 wins - NO consistent
single-read improvement. The win is a scattered-batch-read win.

## Evidence chain (each step byte-verified before the next)

1. Resolver pass - run `e06c9dc6d2f5aba6` (title PPSA99579):
   `../bench/apr-e06c9dc6d2f5aba6-launch.json`. Packaged fixtures resolved with
   exact sizes; missing-file control errno=2; loose `/data` files errno=25.
2. DMA pass - run `b35606772cf3d247`: `../bench/apr-b35606772cf3d247-launch.json`.
   Alternating order, poisoned destinations, every byte compared against the
   POSIX reference; 20 s worker watchdog. Verdict "DMA pass: both read shapes
   verified against POSIX data".
3. Packaged full model - title PPSA99580, run `caa3138ab1271e18`, package
   SHA-256 `3c695a9c...cd9f7` (23,471,081,142 B), installed image SHA-256
   `5a09283a...3a78` (23,446,552,576 B). Gate `apr-model-01`:
   `../bench/apr-model-01.json`. APR ACTIVE 2/2 (ids 0 and 0x1), boot 18.25 s,
   first wave rc=0 (2442 us), no fallback, pool free 0.86 GiB, regression
   battery passed. Verdict: "candidate passed; confirm in paired run".
4. Paired confirmation - `paired-apr-model.js`, n=2 cold TTFT per arm,
   reboot between samples, order A1 A2 B1 B2; confirm iff mean(candidate) <
   mean(G1) - 100 ms. Pre-registered to rule out session drift. RESULT:
   G1 15515/15746 (avg 15630.5) vs APR 9869/9892 (avg 9880.5), delta
   -5750.0 ms - CONFIRMED. Today's G1 matches the stored 15685 ms baseline
   within 55 ms, so the edge is not drift.

## ABI reference (sources: ../ops/apr-ppr/probe.c, dma.c)

Resolve and size:

    int sceKernelAprResolveFilepathsToIds(const char **paths, uint32_t n,
                                          uint32_t *ids, uint32_t *bad);
    int sceKernelAprGetFileSize(uint32_t id, uint64_t *size);

- ID 0 is VALID; `0xffffffff` is the invalid sentinel. IDs are assigned in
  resolution order per session (first file resolved = 0).
- Unpackaged paths return rc!=0 / errno 25 (ENOTTY); missing files errno 2.

Command buffer and submission:

    int sceAmprCommandBufferConstructor(Command *cb);
    int sceAmprAprCommandBufferConstructor(Command *cb, uint64_t *map, uint64_t *sg);
    int sceAmprCommandBufferSetBuffer(Command *cb, void *cmd, uint32_t size);
    int sceAmprCommandBufferReset(Command *cb);
    int sceAmprAprCommandBufferReadFile(Command *cb, uint64_t *map, uint64_t *sg,
                                        uint32_t file_id, void *dest,
                                        uint32_t size, uint64_t offset);
    int sceKernelAprSubmitCommandBufferAndGetId(Command *cb, uint32_t flags,
                                                uint32_t *sid);
    int sceKernelAprWaitCommandBuffer(uint32_t sid);

    typedef struct {              // Command descriptor
        uint16_t type, flags;
        uint32_t offset, num, size;
        void *buffer;
        uint64_t map, sg;
    } Command;

- One command buffer can carry many ReadFile pieces before a single submit
  (the 16-piece batch used flags=1).
- `sceKernelAprWaitCommandBuffer` has NO timeout. Keep it off the title's
  main thread; the diagnostic uses a 20 s worker watchdog.

Direct memory (DMA destinations must be direct-mapped):

    int sceKernelAllocateDirectMemory(int64_t start, int64_t max, size_t bytes,
                                      size_t alignment, int type, int64_t *phys);
    int sceKernelMapDirectMemory(void **ptr, size_t bytes, int prot, int flags,
                                 int64_t phys, size_t offset);

- Working config: alignment 2 MiB, command buffer type 3 (256 KiB), data type
  0, map prot 0xf3. Piece size 256 KiB. `sceKernelGetDirectMemorySize()`
  reported 13,086,228,480 bytes (~12.2 GiB) on this console.
- Release with `sceKernelReleaseDirectMemory` only after all submitted reads
  complete.

Engine-side tuning that produced the gate numbers (k6c lineage defaults):
sync 24 MiB, prefetch 36 MiB x 4 banks, priority 1, copy_threads=4, plus
`LLAMA_COMPACT_KPOOL=1`, `LLAMA_PREAD_THREADS=4`, `LLAMA_MOE_SPAN_GAP=1`.
The engine keeps a POSIX pread fallback when resolution yields 0 files.

## Constraints (hard-won; do not re-litigate without new evidence)

1. PACKAGED FILES ONLY. PPR-registered content (installed package, /app0)
   resolves; loose `/data` files and ShadowMount-folder paths return ENOTTY
   (25). Adoption means shipping data inside a package or registering it.
2. BATCH PATTERN. Scattered multi-piece batches win big; single reads do not
   improve consistently. Large sequential streams already near NVMe limits
   will not see multiples.
3. LAUNCH REQUIREMENT: `downloadDataSize` must be >= 256 (MiB) on firmware
   13.00; 16 fails launch with 0x80a40087.
4. PACKAGING TOOLCHAIN: LibUltraPkg v3.0.0 (knutwurst/ps5-ultrapack, commit
   2017128c8dff6e7f3389fda0653946b3688026a0). The original LibProsperoPkg
   (be799903) image failed launch (EICV 0x80020060). Full verification
   (all outer-PFS block checksums, NAPS decode, inner-file round-trip) is
   mandatory before staging - see ../ops/apr-ppr/Pack.cs.
5. INSTALL IS ASYNCHRONOUS. The manager's pkg_install task reports "done" in
   seconds - that is dispatch only. Real install: appmeta + databases, then
   PlayGo staging under /user/playgo/app/<contentId>/00/ (~5.2 min for
   23.4 GB), then finalization into /user/app/<titleId>/. Verify the
   installed image by SHA-256 readback, never by task state. The installed
   app.json (fake=true) carries a pieces[0].url referencing the staged pkg,
   but that is provenance only: the 2026-12-12 adoption deleted the staged
   pkg and the title relaunched, served the model and passed the regression
   battery. The installed image is self-contained; the local pkg stays only
   as a rebuild artifact.
6. ONE TITLE AT A TIME. PPSA99575 (G1), PPSA99579 (diagnostic) and the APR
   model titles (PPSA99580/99581) cannot run simultaneously. FPKG launch needs
   the kstuff FPKG patch active. Never force-close production; wait for a
   quiet window (20 s idle, zero processing/deferred, stable counters).
7. TIMING HONESTY: microbenchmark timings exclude warmup, byte comparison and
   report writes; APR includes the staging copy. The working set was small and
   warmed - it measures neither cold SSD bandwidth nor inference. The inference
   numbers in the table are the real-workload evidence; the baseline session
   difference is why the paired confirmation exists.

## Toolchain inventory

- `../ops/apr-ppr/build.sh` - diagnostic title (probe + DMA fixtures)
- `../ops/apr-ppr/model-build.sh` - private relink of the production build for
  the packaged-model candidate (fails on unexpected source anchors)
- `../ops/apr-ppr/probe.c`, `dma.c`, `dma.h` - canonical ABI reference code
- `../ops/apr-ppr/launch-status.c` - foreground-user title launcher with
  persistent launch status
- `../ops/apr-ppr/Pack.cs` + `Pack.csproj` - LibUltraPkg v3 packaging with full
  verification, installed-prefix digest and shard round-trip
- `../ops/apr-ppr/console.mjs` - guarded stage / install / verify / gate /
  restore runner (idle-window enforcement, G1 restoration, config checks)
- `../ops/apr-ppr/model-gate.mjs` - matched cold-TTFT + regression + depth
  screens with the pre-registered no-regression comparison
- `../ops/apr-ppr/shards.mjs` - resumable LAN download of model shards
- `paired-apr-model.js` - paired G1-vs-candidate TTFT confirmation
- Evidence: `../bench/apr-*-launch.json`, `../bench/apr-model-01.json`,
  `../bench/paired-apr-model.json`
- G1 configuration archive: `deploy-162/apr-rollback-1797112563383/`
  (verified eboot, launcher, env, args and model selection; no weights)

## Reuse checklist for other workloads ("the rest of the console")

1. Package the data (Pack.cs pipeline; keep downloadDataSize >= 256).
2. Install and verify the installed image by hash (console.mjs pattern).
3. Resolve paths to IDs at startup; treat 0xffffffff as failure, 0 as valid.
4. Submit multi-piece ReadFile batches into direct memory; keep the wait off
   the main thread with a watchdog; fall back to pread when resolution fails.
5. Gate any adoption: correctness battery first, then matched rate
   measurements against a same-session baseline, then paired confirmation.

## IQ3 quant campaign: 2026-12-13 - verdict

- Same Huihui merge re-quantized one rung up (UD-IQ2_XXS -> UD-IQ3_XXS,
  pinned revision f7b1234e), built as PPSA99582 "PS5LM APR Uncensored IQ3"
  (run 3077b023c6bcef5b) with --moe-cache-mib trimmed 7168 -> 6656 to hold
  the 0.75 GiB pool floor against the +0.441 GiB resident growth. Shard 2
  is byte-identical to production, so the abliterated merge is preserved.
- Paired single-session gate apr-iq3-01 (seed 3662892709, evidence
  ../bench/apr-iq3-01.json): both arms ACTIVE 2/2, wave rc=0, no fallback,
  391/391 + tools + vision both arms; IQ3 pool free 0.91 GiB (the 6656
  trim validated the fit projection). Rates all regressed: prefill
  -30.6%, cold decode -26.6%, hot -20.4%, warm -17.3%, TTFT +18.5%
  (9894 -> 11723 ms). MoE thrash signature: cumulative pf_wait 9.4x,
  streamed expert volume 6.8x at similar hit rates - expert size against
  ~51% cache coverage dominates the cost.
- Quality at temperature 0: mixed, no clear gain. History recall hedged
  (worse); satire more direct (better); battery parity. Fails the
  adoption criterion (no rate regression + at least one improvement).
- Verdict: REJECT for production. PPSA99582 remains installed as a
  labeled option; switch with `node ops/apr-ppr/prod.mjs iq3`, restore
  with `prod.mjs huihui`. Production stays PPSA99581. Receipts:
  ../bench/apr-iq3-01.json and the six battery/screen files beside it.

## Production: Huihui APR, 2026-12-13 UTC

- PPSA99581, run `1af61b5b344742ec`, launched via
  `/data/PS5LM/launch-apr-production.elf` (launcher SHA-256 `a61ff71b...7a4ceff5`).
  Control with `node ../ops/apr-ppr/prod.mjs status|start|stop|switch|warmup`.
- The original APR speedup above was measured with the stock model. The
  owner accepted the separate weight comparison: hot decode +11.02%, cold
  unchanged, prefill -0.51%, warm decode -2.29% versus stock APR
  (`../bench/apr-huihui-02.json`). The strict rate gate remains recorded as HOLD.
- The staged package passed SHA-256; the installed image was checked by
  metadata and size only. After removing the installer, stock title and loose
  shards, the production launcher booted with APR ACTIVE 2/2, 0.86 GiB free
  at ready, and math, tool calls and vision passed
  (`../bench/battery-159-apr-huihui-02-clean.json`).
- PC artifacts: `deploy-162/apr-model-02/` retains configuration, receipts
  and launcher, not its 21.86 GiB package or source GGUFs. The original
  package and all three stock weight sets were removed earlier. On 2026-12-13
  the remaining Huihui shards, MTP and projector GGUFs, diagnostic/model
  PKGs and both app ZIPs were also removed. No PC model or package weights
  are retained. G1 and original APR need their weights reacquired; original
  APR also needs a rebuild and reinstall. Production stays unchanged.
  Console vision continues to use `/data/PS5LM/models/mmproj-F16.gguf`;
  the PC copy is no longer needed to run the console.
- Removal checksums are recorded in ignored
  `deploy-162/pc-artifact-checksums.sha256`. Documents, source, launchers,
  configuration and benchmark evidence stay; GitHub receives no GGUF/PKG
  binaries. Rebuilding needs the source GGUFs downloaded again.
- Operational deltas vs the G1 era: logs are apr-app.log / apr-llama.log,
  quit signal is apr-quit, args are packaged (read-only; changing them
  needs a package rebuild), env.txt + optional apr-tune.txt still apply,
  settings auto_load=false so nothing autostarts at boot - start production
  with `prod.mjs start` after a console reboot.

## Initial APR adoption: 2026-12-12

- PPSA99580 was the original production title. The quiet-window switch,
  health, model path and APR ACTIVE 2/2 checks passed. Regression evidence:
  `../bench/battery-159-apr-prod-adopt.json` and, after removal of the staged
  installer and relaunch, `../bench/battery-159-apr-prod-nopkg.json`.
- Console cleanup (2026-12-12): staged source pkg (23.47 GB, delete tested
  safe), four diagnostic run pkgs/elfs/reports, old probe files, qsa_kv
  captures (680 MB) and MoE trace scratch removed; ~219 GiB free. Old
  PS5LM artifacts only - no other console content touched.
- This repo has no git remote configured; all commits are local until a
  push target is provided.
