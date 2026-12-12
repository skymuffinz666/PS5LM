Title: APR DMA in the wild: activation recipe + measured results for 0041/0042 (5.1x prefill, 1.59x cold TTFT on a 23.5 GB model)

---

**TL;DR:** 0041/0042 ship in main but stay inert on a stock setup - the
resolver silently rejects every `/data` path, the engine falls back to pread,
and nobody realizes the hardware DMA path is sitting right there. We packaged
the model, lit it up, and measured it end to end on a 23.5 GB Qwen4-35B-A3B:
**5.1x prefill (89 -> 457 tok/s), 1.59x cold TTFT (15.7 s -> 9.8 s), paired
and drift-checked, adopted as production.** Every gate passed, zero
regressions, and our lab console runs this build today. Here is the full
recipe, the numbers, and the hard constraints so anyone can reproduce it.

0041 (apr-prefetch) and 0042 (apr-turbo) are in main, but nothing in the repo
says what it takes to make the APR fast path actually engage on a real model
load, or what it delivers. We ran the full experiment on a lab console
(firmware 13.00, kstuff-ng 1.04) with the Qwen4-35B-A3B UD-IQ2_XXS pair
(23,471,081,142 B total), and adopted the result as production. Summary:

## The key finding: the resolver only accepts PPR-packaged files

`sceKernelAprResolveFilepathsToIds` resolves files installed through the
package system (under `/app0`, `/user/app/...`). Loose `/data` files return
errno 25 - every resolve fails, 0 files resolve, and the engine falls back to
pread silently. So on the stock setup (models on `/data`) 0041/0042 are
inert. Packaging the model shards into a title pkg and installing it is what
activates the hardware DMA path.

With the model packaged, the resolver reports 2/2 files ACTIVE and the DMA
engine engages.

## Measured results (same console, same session, paired)

Full inference gate, candidate (packaged, APR) vs G1 baseline (unpackaged,
pread), all metrics improved, no regressions:

| metric              | G1 (pread) | APR packaged | ratio |
|---------------------|------------|--------------|-------|
| prefill             | 89.2 tok/s | 456.5 tok/s  | 5.1x  |
| cold TTFT (4043 tok)| 15685 ms   | 9843 ms      | 1.59x |
| cold decode         | 26.8 tok/s | 41.0 tok/s   | 1.53x |
| hot decode          | 31.5 tok/s | 36.6 tok/s   | 1.16x |
| warm decode         | 35.5 tok/s | 41.5 tok/s   | 1.17x |

Pre-registered paired confirmation (n=2 cold TTFT per arm, reboot between
samples, same session, to rule out drift):

- arm A (G1): 15515 / 15746 ms, avg 15630.5
- arm B (APR): 9869 / 9892 ms, avg 9880.5
- delta: -5750 ms (criterion was -100 ms). Today's G1 matched the stored
  baseline within 55 ms, so the edge is not session drift.

Regressions: 391/391 arithmetic battery, tool calls, vision all pass. Boot
18.25 s, first wave rc=0, pool 0.86 GiB free at ready (gate floor 0.75).

Microbenchmark context: 16x256 KiB pieces in one command buffer show a 4.55x
APR+copy win (16/16 batches); single-read patterns show no consistent win.
The batch pattern matters, not just the resolver.

## Activation recipe / hard constraints

1. Packaged-only. Files must be PPR-packaged and installed; `/data` paths
   do not resolve (errno 25). The engine's 0-files-resolved fallback to
   pread is silent - check the engine report / resolve counts, don't assume.
2. `downloadDataSize` must be >= 256 (MiB) on firmware 13.00. We saw 16 fail
   launch with `0x80a40087` until raised.
3. Packaging toolchain: the original LibProsperoPkg produced packages that
   fail launch (EICV `0x80020060`). LibUltraPkg v3.0.0 packages install and
   launch cleanly. (Our Pack.dll build is available if useful.)
4. Install is asynchronous. The pkg_install task reports "done" in seconds -
   that is dispatch only. Real install: appmeta/databases, then PlayGo
   staging under `/user/playgo/app/<contentId>/00/` (~5.2 min for 23.4 GB),
   then finalization into `/user/app/<titleId>/`. Verify by SHA-256 readback
   of the installed image, never by task state.
5. The installed `app.json` (fake=true) references the source pkg path in
   `pieces[0].url`, but that is provenance only: we deleted the staged pkg
   after install and the title relaunched, served the model, and passed the
   regression battery. The installed image is self-contained.
6. One title at a time: both production and candidate bind port 8081.
7. Timing honesty: cold-start TTFT measured with a fixed prompt and stream
   first-delta, reboot between samples, both arms in one session.

## ABI essentials (from our reference implementations)

- `sceKernelAprResolveFilepathsToIds`: ids are 0-based and assigned in
  resolution order; `0xffffffff` is the invalid sentinel.
- `sceAmprAprCommandBufferReadFile`: pieces land in direct memory. Direct
  memory: 2 MiB alignment, prot 0xf3. Command buffer type 3, data type 0,
  piece size 256 KiB.
- `sceKernelAprSubmitCommandBufferAndGetId` /
  `sceKernelAprWaitCommandBuffer`: the wait has NO timeout - keep it off the
  main thread with a watchdog.
- Engine tuning that shipped with our adoption: `LLAMA_COMPACT_KPOOL=1`,
  `LLAMA_PREAD_THREADS=4`, `LLAMA_MOE_SPAN_GAP=1`.

## Fork-side patch stack results (0043-0109, not in main)

Our llama.cpp patch stack ran past 0042 through k-stage experiments; verdicts
so far: N=4 pread threads adopted (k6a), two candidates rejected (k5, k6c
G2), one promoted (k1 = IQ1/IQ2/IQ3 grid tables to storage buffer, from
upstream 04586184c). Happy to PR the adopted ones as a batch.

We also have the packaging + gate harness (resolve probe, DMA microbench,
package build/verify, matched TTFT/regression/screen runner) and can share
it as a branch or separate repo if useful for reproducing the numbers. Our
lab console is running this as production today - the fastest Qwen4 prefill
we have measured on PS5LM so far, and the DMA path is now proven to carry a
full 23.5 GB model at line speed.

---
<!-- POSTED RECORD (not part of the issue body) -->
Posted as cobanov/PS5LM#164 - https://github.com/cobanov/PS5LM/issues/164
2026-12-12 by skymuffinz666, state: open, author_association: NONE.
Body extracted from this file via: title = line 1 after "Title: ", body =
everything after the first standalone "---" line.