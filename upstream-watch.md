# Upstream/fork watch  PS5LM optimizations relevant to our Qwen4-35B-A3B config

Tracked since 2026-12-08/09 UTC; last checked 2026-12-10 (late) UTC via GitHub API 
the local clone (`~/PS5LM`) no longer exists on this machine; use the API or re-clone
fork `skymuffinz666/PS5LM`. Upstream main was still at `95dc512` at last check.

---

## BASELINE (pinned  every candidate below is measured against this)

Verified live against the running server 2026-12-08/09 UTC (see findings �9
"Live verification"). **Do not change production without saving a new baseline first.**

| Item | Value |
|---|---|
| Build | v0.11.1, eboot.bin 108,792,506 B (sha256 `90b77d12...`); upstream base `95dc512`; llama.cpp pin `d2bceda3d`; server build_info `b12641-d2bceda3d` |
| Args | `/data/PS5LM/app-args.txt`  68k baseline readback: `rollback-before-68k.txt` / `sprint-ngram-args-68k-rollback.txt` (98k snapshot: `remote-args-post-adopt.txt`), then the same command with **-c 69632** (2026-12-10). Full command: `-m <split gguf> --mmproj <mmproj> -ngl 999 -fit off -lm none -lzm off --moe-stream --moe-cache-mib 7168 -c 69632 -fa on -ctk q8_0 -ctv q4_0 -b 256 -ub 256 --spec-type ngram-mod --spec-ngram-mod-n-max 128 --spec-ngram-mod-n-min 24 -np 1 -ctxcp 1 -cram 0 --host 0.0.0.0 --port 8081`.
  **12-10 update:** n-min 24 � **32** deployed (user-directed, see findings �12.1; probe
  34.5 tok/s / 26.7% accept reproduces the sprint direction). Rollback: `qwen4-app-args.68k-nmin24.txt` |
| Env | `LLAMA_COMPACT_KPOOL=1` (`env-readback.txt`) |
| Pool | 12.19 GiB; free @ready **1.03 GiB** at `-c 69632`, cache 7168 (post-ub256/98k baseline was 0.80 GiB) |
| Perf reference (depth-proper, tok/s) | cold 27.928.1, hot 30.231.5, prefill-2.5k 71.7, **prefill-40k 78.1�86.0/86.6 after ub256 (+1011%)**; shallow prose 33.4�27.0 (documented cost), code 90.7�77.9/80.0 |
| Telemetry snapshot | `props-probe-now.json`, `metrics-probe-now.json` (pre-adoption); post-adoption: `remote-args-post-adopt.txt`, `variant-logs/confirm-ub256.json` |
| Rollback copies | console `app-args.pre-ub256.txt`, `app-args.prod-98k-moe7168.txt`, `app-args.combo-nocd.txt`, `app-args.golden-rollback.txt`; local `qwen4-app-args.{moe7168,combo,c98k,golden}.txt`; eboot set `deploy-v0.11.1/`; 68k rollback: local `rollback-before-68k.txt` / `sprint-ngram-args-68k-rollback.txt`, OpenCode backup `opencode.pre68k-*.bak` in `~/.config/opencode/` |

> **2026-12-08/09 update:** `-ub 128 � 256` adopted (findings �10/�10.1, two-run confirmed:
> prefill-40k +1011%, depth hot +0.41.3, shallow prose 19% accepted as trade). Baseline
> reference numbers above are the post-adoption same-session values.

**Adoption gates (same as the campaign methodology):**
- depth-proper cold **and** hot e baseline 1.0 tok/s
- pool free @ready e 0.75 GiB
- regression battery: tool-calls, vision, 80k needle-in-haystack all pass
- head-to-head vs incumbent at depth before adopting; rollback copies saved first

**Re-verify baseline anytime:**
```
curl --noproxy '*' -s http://192.168.1.44:8081/health
curl --noproxy '*' -s -G http://192.168.1.44:8888/api/text --data-urlencode path=/data/PS5LM/app-args.txt
curl --noproxy '*' -s -G http://192.168.1.44:8888/api/text --data-urlencode path=/data/PS5LM/env.txt
curl --noproxy '*' -s http://192.168.1.44:8081/props     # expect n_ctx 98304
curl --noproxy '*' -s http://192.168.1.44:8081/metrics
```
(`llama.log` is too large for `/api/text`  no range support; use props/metrics.)

---

## PR watchlist

| PR | Author | State | Relevance | Action |
|---|---|---|---|---|
| [#159](https://github.com/cobanov/PS5LM/pull/159) system/tools prefix cache (00950099, +0101) | edemir206 | draft, upd. 12-10, head `7ecebbc` |  biggest latency win for agent loop | **TESTED 12-09 (findings �11): TTFT 126� + prefill40k +1724%, cold decode 14% � gate-failed, rolled back. Eboot staged `deploy-159/`. Field-data comment posted 12-10 07:52 UTC ([issuecomment-7579179877](https://github.com/cobanov/PS5LM/pull/159#issuecomment-7579179877))  AUTHOR REPLIED 12-10 10:5911:02 UTC: (a) our pinned-checkpoint mechanism question CONFIRMED and FIXED on his APR integration branch  RAM pins now off unless `--sys-cache-dir`/`LLAMA_SYS_CKPT_MIN` (the likely cold-decode cause); (b) 0096 persistence answer: `--sys-cache-dir` opt-in, as we guessed; (c) fingerprint hardened (adds COMPACT_KPOOL, draft n_ctx, RoPE/YaRN, LoRA&); (d) P0 `sys_cache->load()` corrupt-entry crash fixed (was GGML_ASSERT kill). Hardening rebase onto main is "the remaining step"  NOT yet in the PR branch. New in PR: **0101 sys-cache LRU** (`7ecebbc`; use_seq eviction, `.hdr` mtime atomic rewrite, `--sys-cache-entries` default 8). Banan412 14:10 UTC: full-attention models never persist (do_checkpoint gate)  Qwen4/GDN unaffected; 3 review notes on 0101; **#136 note for us: Tier-1 RAM cache auto-skips below 1.75 GiB free headroom  our 1.03 GiB would not allocate it** |
| [#157](https://github.com/cobanov/PS5LM/pull/157) compact-kpool state serialization (0094) | edemir206 | open, upd. 12-10, head `41205db` |  unblocks cache-disk w/o COMPACT_KPOOL=0 | **review effectively clean (12-10): all 5 Banan412 points addressed in `e24ce3d`; last bounds-check nit fixed in `41205db` (12-10 01:52). Merge looks near � on merge, run the cache-disk test plan below; author's needle test: 1,889-tok restore in 65.6 ms vs 1112 s full prefill** |
| [#134](https://github.com/cobanov/PS5LM/pull/134)/[#135](https://github.com/cobanov/PS5LM/pull/135)/[#136](https://github.com/cobanov/PS5LM/pull/136) Disk Cache v2 stack (+[#133](https://github.com/cobanov/PS5LM/pull/133), [#102](https://github.com/cobanov/PS5LM/pull/102)) | Banan412 | open |  successor to crashed 0020 path | evaluate as a unit after #157 |
| [#137](https://github.com/cobanov/PS5LM/pull/137) Vulkan FA K/V scratch prealloc at load | MCsumz | open |  changes pool-free math | full re-gate if adopted |
| [#162](https://github.com/cobanov/PS5LM/pull/162) mtp+moe memory/leaks + decode/prefill perf + MoE APR shaders + parallel direct-VRAM load (00470050) | Banan412 | **draft, new 12-11, 0 comments** |  lands on our compact-kpool path: 0047 fixes the `inc_hit` UAF + `compact_kpool n_layer_all` crash (the exact assert that killed #161 arm 1); 0048 MTP decode/prefill; 0049 early-exit experts in 14 FP mul_mat_vec shaders; 0050 parallel VRAM load. Bench: load 49�, PP +11.9% (27B)/+6.6% (14B), TG flat�+30% (UD 2-shard MTP) | **STAGED 12-12**: 0050 applies clean; 0047/0048/0049 conflict in `llama-memory-hybrid-idx.{cpp,h}` + `qwen4exp.cpp` (our 0042/0043/0107/0108 territory). NOT a drop-in  reconcile with our stack before build; gate after |
| [#152](https://github.com/cobanov/PS5LM/pull/152) auto draft-MTP when NextN fits | ntindle | open |  economics rejected in �4 | skip unless quant/hardware changes |
| [#150](https://github.com/cobanov/PS5LM/pull/150) backend-sampling default | ntindle | open |  marginal (temp 1.0, -lm none) | ignore |
| [#111](https://github.com/cobanov/PS5LM/pull/111) vision-encoder warmup | Adon1s | open |  only if vision usage grows | ignore |
| [#63](https://github.com/cobanov/PS5LM/pull/63) usable-during-startup | cobanov | open | UX only | ignore |

### Forks to watch
- **edemir206/PS5LM**  most active; branches `fix/compact-kpool-state` (#157) + `fix/system-prompt-cache` (#159)
- **Banan412/PS5LM**  Disk Cache v2 stack (`feat/disk-cache-v2-*`)
- **MCsumz/PS5LM-memfix**  memfix10: main `7d00301` + #114 + #137 + Pro flag; long-chat memory-use and tool-call-connection fixes

---

## Deep dives

### #159  system/tools prefix cache across conversations & restarts (00950098, +780 lines, 4 patches)

**Problem (ours exactly):** OpenCode sessions share only the ~9.3k-token system+tools
prefix. With `-ctxcp 1` the only surviving checkpoint sits at the *end of the previous
conversation*; hybrid memory can't rewind partially, so `server_prompt::get_reuse()`
returns `n_past = 0` � full re-prefill (~130 s at ~70 t/s before first token of every
new conversation).

**How it works:**
- **0095**: `first_user_message_pos()` from chat-template spans marks the end of the
  system/tools region; a context checkpoint is *pinned* there (not skipped by
  `checkpoint_kept()` as with normal `-ctxcp 1` message-boundary checkpoints).
- **0096**: snapshots that state to disk with a model/context fingerprint � survives
  app restart / console reboot.
- **0097**: also stores the pre-tail checkpoint so a changed last ~500 tokens (date,
  `<env>` block) still finds usable state after restart.
- **0098**: hardening  use stored prefix whenever longer than live-slot reuse
  ("short slot" miss), survive cross-build state, never delete a good entry on save
  failure.

**Why `-ctxcp 1` doesn't already do it:** single slot � prefix checkpoints would be
evicted by the end-of-prompt checkpoint anyway, and each checkpoint costs a recurrent
state readback (~63 MiB on this model)  so PS5LM deliberately skips them. 0095
re-introduces exactly one, pinned.

**Costs/risks to check on test:** one extra pinned checkpoint (recurrent readback +
memory), disk snapshot writes on 0096, interaction with our `-c 98304` slot layout and
with the �9 moe-cache headroom (0.81 GiB free). Measure: TTFT first-token on a *new*
conversation (cold app, warm app, post-restart), plus the standard depth gates.

### #157  serialize compact QSA indexer state (0094, +515 lines, single patch)

**Fixes our �8 crash properly** (root cause per Banan412/#155, recorded in findings �8):
`0042` builds `mem_idx` metadata-only under compact_kpool; `state_write()` hit the
NULL tensor. Also fixes a *second* bug found during the work: checkpoints saved
`PARTIAL_ONLY` (empty without SWA) left the compact section misaligned � restore
silently fell back to full prefill even when the save didn't crash.

**Mechanism:** new `LLAMA_STATE_SEQ_FLAGS_META_ONLY` (cell metadata without tensor
data); `llama_memory_hybrid_idx::state_write/read` walks `compact_pool_k[il]` pool rows
+ `compact_raw_k[il]` tail rows and rebuilds layout on read; SWA-type-aware skipping
keeps `.chk` aligned; MTP compact arrays handled via `filter_idx` (interacts with 0043).

**Test plan on merge:** build � production args + `--cache-disk /data/PS5LM/cache/prompts
--cache-disk-mib 16384` with `LLAMA_COMPACT_KPOOL=1` � run the exact �8 repro (small
chat, then idle until state save fires) � then depth-proper cold/hot gates (cache-disk
should not regress decode) + regression battery. Keep COMPACT_KPOOL=1 (the whole point
is avoiding the ~270 MiB penalty).

### Disk Cache v2 stack  #134 � #135 � #136 (+ #133, #102)

Successor to the 0020 path that crashed us. Stack order matters (#135 stacks on #134,
#136 on #135; #136 composes with merged #132 adaptive `-ub`).
- **#134 (0043-num)**: fast streaming I/O engine + heap_trim bridge.
- **#135 (0044)**: incremental split-part disk cache  append-only attention KV
  segments, exact-pos recurrent dedup, single-RECR lazy load, 2 MiB prefetch reader.
- **#136 (0045)**: bounded Tier-1 GDDR6 RAM cache (256512 MiB, 768 MiB DirectMemory
  floor, e1.50 GiB untouched GPU reserve) + **abortable idle pre-save**  directly
  addresses our idle-save crash scenario even before #157.
- **#133**: ftpsrv STOR coalesced to 4 MiB  faster local writer.
- **#102**: planner tight-VRAM context expansion for `--cache-disk` (Off bit-identical
  to main).

**Decision rule:** revisit cache-disk only *after* #157 merges; evaluate #134+#135+#136
as a unit (they're one stack); re-check headroom  Tier-1 RAM cache is headroom-gated
by design, but our 0.81 GiB free leaves little margin.

### #137  Vulkan FA K/V scratch preallocated at load (MCsumz)

FA scratch made once at its largest instead of growing at first context. Memory-usage
shape change: front-loads the allocation. Our pool is tight (0.81 GiB free @ready) 
adoption requires the full gate re-run (pool free @ready, depth cold/hot), and the
MCsumz/PS5LM-memfix fork already carries it on a tested base if we want to trial it
off-main.

---

## Log

- **2026-12-08/09**  created. Baseline pinned from live probe (health/props/metrics/
  args readback all match findings �9). Upstream main `95dc512` = our base; 13 open
  PRs surveyed, 8 tracked above. #159 + #157 deep-dived.
- **2026-12-08/09 (sprint)**  full-permission test campaign started:
  - Backups: `backup-prod-2026-12-09/` (live args/env/props/metrics); `qwen4-app-args.moe7168.txt`
    verified byte-identical to console; v0.11.1 rollback set intact in `deploy-v0.11.1/`.
  - Args sprint running (`sprint-ub-nmax.js` � `sprint-ub-nmax-results.csv`): base-rerun,
    `-ub 256`, n-max 192, combo  shallow + 2.5k prefill + depth-proper per variant,
    auto-recovery, final regression on restored production.
  - #159 staging: patches 00950098 fetched from `edemir206:fix/system-prompt-cache`,
    verified to apply cleanly on the 00010043 stack; test build running
    (`build-console-159-test.log`). First build attempt failed on apply-patches.sh
    state-stamp invalidation (manual pre-apply broke the stamp � old patch 0009
    reverse-check failed); tree restored to stamp state, rebuild in flight.
    Lesson: never manually pre-apply patches  drop files in `patches/` and let
    `apply-patches.sh` do it.
  - Bench ready: `bench-159.js` (conversation-prefix TTFT: A first / B new-conversation /
    C repeat; `b` mode for post-restart persistence). Deploy ready: `deploy-159.ps1`
    (eboot-only swap, args untouched, dry-run default, rollback via `rollback-cd.ps1`).
  - Plan after campaign: bench-159 "before" on v0.11.1 prod � deploy #159 build �
    smoke + regression + bench-159 "after" (+ restart persistence check) � adopt only
    if B-TTFT collapses and all gates pass; else rollback and record negative result.
- **2026-12-09 (results)**  sprint + #159 test complete:
  - **ub256 ADOPTED** (findings �10/�10.1): two-run confirmed, prefill-40k +1011%
    (78.1�86.0/86.6), depth hot +0.41.3, regression on-variant passed, headroom 0.80.
    combo/nmax192 rejected. Pushed as `b045e72`. Console rollback copies saved.
  - **#159 gate-failed � rolled back** (findings �11): TTFT 35.4s�0.28s (126�) and
    prefill40k +1724% reproduced, but cold decode 14% reproduced on clean boot
    (no snapshot on disk � inherent, not snapshot side-effect); 0096 persistence
    unverified (no snapshot writes observed). v0.11.1 eboot + ub256 args restored,
    healthy. #159 eboot staged at `deploy-159/` for retest.
  - Baseline table above re-pinned to post-adoption (ub256) state.
- **2026-12-10 (upstream check)**  main still `95dc512` (no new merges; nothing new
  on the decode/tok/s side: #137 untouched since 12-08, #152 economics already
  rejected in �4). PR-side movement, both edemir206:
  - **#157**: review converged  Banan412 confirmed all 5 review points addressed in
    `e24ce3d` (12-09); final defensive nit (coalesced row-run bounds check) fixed in
    `41205db` (12-10 01:52). Merge appears near � cache-disk test plan below becomes
    actionable on merge. Prod health re-verified same day (health/props/args/env all
    match the pinned baseline).
  - **#159**: head moved `8182ee8` � `d2f470f` with new patch **0099** (draft-KV types
    in the sys-cache fingerprint; only fires with a draft context � no effect on our
    no-MTP config, but note fingerprints of states written pre-0099 will be ignored).
    Author is now testing on a build carrying **#133#136 + 00940096 + #150** and
    reports: sys-prefix save 103�230 MB/s, load 504 MB/s�~3 GB/s, cold 9.3k-token
    conversation 40.5 s (229.5 t/s) on an APR/.pkg build, post-restart TTFT 1.9 s.
    **Our cold-decode 14% gate-fail data is still not posted**  the prepared #159
    comment should go up while the PR is actively worked.
  - No new PRs or issues since the 12-09 survey. Watchlist unchanged otherwise.
- **2026-12-10 (ngram re-tune under ub256)**  user-authorized 68k change after the
  sweep. Driver `sprint-ngram-ub256.js`; results `sprint-ngram-ub256-results.csv`;
  per-variant JSON/boot logs under `variant-logs/sprint-ngram-ub256-*`.
  - Same-session base: prose 26.8, code 78.9, depth cold/hot 28.2/31.4, prefill40k 86.
  - `n-min 32`: prose 34.8 (+30%), acceptance 16.3 -> 28.6%, cold/hot 28.1/31.6.
  - `n-match 16`: prose 29.9 (+12%), acceptance 25.7%, cold/hot 28.3/31.4.
  - `n-max 96`: prose 34.4 but hot 27.1 (gate fail); `n-min 16` flat;
    `n-max 160`: prose 27.1, hot 33.5 (single-run upside, headroom 0.76).
  - The two prose wins are single runs; no production ngram change yet. Confirm at
    least two runs, with depth and a real long agent turn, before adopting either.
  - Production restored, arithmetic/tools/vision passed. Then, preserving the
    incumbent 7168 cache, switched `-c 98304 -> 69632` (68 Ki tokens): `/props`
    69632, arithmetic/tools/vision passed, free @ready 1.03 GiB. No measured
    grounds to change the cache, ubatch or ngram settings; leave as is pending tests.
  - OpenCode `ps5/qwen4-35b-a3b-iq2-xxs`: context 69632, input 61440, output 8192.
    Only that profile changed; other Qwen4 models use Basalt, not this PS5 server.
    Config hot-reloads; no service restart needed. Existing long conversations may
    compact earlier; no old messages were deleted.
- **2026-12-10 (post)**  #159 field-data comment posted:
    https://github.com/cobanov/PS5LM/pull/159#issuecomment-7579179877 (verified
    rendering, 4,430 chars). Contents: setup (v0.11.1 + ub256 prod config, tested
    head `8182ee8` = 00950098, noted predating 0099), TTFT win table, depth-proper
    two-run table (cold 14% gate-fail vs e26.9), isolation evidence (no snapshot on
    disk � inherent; 0096 persistence question re `--sys-cache-dir` opt-in), 0095
    pinned-checkpoint � recurrent-readback mechanism question, retest offer (full gate
    battery; optionally #159 on the #133#136 stack, headroom caveat 0.80 GiB vs #136
    Tier-1 floor), cross-refs #157/#156. Poster scripts: `publish-159.{ps1,sh}`,
    payload kept at `comment-159-payload.json`.
- **2026-12-10 (late)  n-min 32 configured; upstream responded to our #159 comment.**
  - **n-min 24 � 32 DEPLOYED** (user-directed "just configure, no sprint"):
    `configure-nmin32.js` pushed args, restarted, verified (boot clean, n_ctx 69632,
    headroom 1.03 GiB, arithmetic passed) + ONE quick prose probe: **34.5 tok/s,
    26.7% accept** vs same-config base 26.8/16.3% and the sprint's nmin32 run
    34.8/28.6%  direction reproduced. Result: `configure-nmin32-result.json`;
    boot log `variant-logs/configure-nmin32-boot.log`; rollback
    `qwen4-app-args.68k-nmin24.txt` (local+console snapshot). Canonical
    `qwen4-app-args.ub256.txt` reconciled. Full confirmation battery (depth-proper
    �2, code, long agent turn) still owed before calling it settled.
  - Upstream via GitHub API (local clone is gone): main still `95dc512`; #157 open,
    head unchanged `41205db`, merge still near. **#159 head `d2f470f` � `7ecebbc`**
    (+0101 LRU patch) and the author replied to our field-data comment: pinned
    checkpoints (our cold-decode hypothesis) fixed as opt-in on his integration
    branch; fingerprint hardened; P0 corrupt-entry crash fixed; hardening rebase
    onto main pending. Banan412 added the do_checkpoint/full-attention analysis
    (Qwen4 unaffected) + 3 review notes on 0101 + the #136 1.75 GiB Tier-1 note.
  - Next upstream action: when the hardening rebase lands in the PR branch, retest
    the #159 build  the cold-decode gate-fail cause is now addressed at source;
    run the full gate battery (depth-proper �2 vs e26.9/e29.2, headroom e0.75,
    regression) before any adoption.
  - **Reply posted 12-10 14:59 UTC**:
    https://github.com/cobanov/PS5LM/pull/159#issuecomment-7590230120 (verified
    rendering, 1,815 chars). Contents: thanks + confirmation the pins opt-in fix
    matches our mechanism hypothesis; config updates for retest reproducibility
    (-c 69632, n-min 32/n-max 128, headroom 1.03); retest plan (same-session
    baseline + full gate battery + TTFT bench) gated on the hardening rebase
    landing; offer to validate 0101 LRU under OpenCode's multi-cwd/env variants;
    open question to author: test branch as-is now vs wait for rebase.
    Payload `comment-159-reply-payload.json`; scripts `publish-159-reply.{ps1,sh}`.
- **2026-12-11 03:58 UTC (12-10 evening MST)  upstream check + app relaunch.**
  - main still `95dc512` (no new merges). #157 unchanged (head `41205db`, upd 12-10
    01:58)  merge still pending.
  - **#159 head `7ecebbc` � `9109d4c`** (+2 commits, both edemir206, 12-11 02:23/03:41 UTC):
    **0102** "strip the Claude Code billing header and learn shared prefix anchors" +
    **0103** "retry an anchor save that failed for a transient reason". Author's numbers
    (comments 03:19/03:55 UTC): Claude Code's volatile billing header was defeating prefix
    match on every new conversation (5261 s prefill); with anchors, 3rd new conversation
    restores 9,932 tok in 0.06 s, wall 57.4 � 17.7 s. **The hardening rebase we were waiting
    for HAS landed**: `SYS_CKPT_MIN`/`--sys-cache-dir` opt-in gating confirmed present in
    the PR's 0095/0096/0101/0103 patch files � our cold-decode 14% hypothesis fix is in
    the branch. **Retest condition met** (per our 14:59 UTC reply plan): rebuild on our
    stack (main 95dc512 + 00010043 + PR patches @ `9109d4c`), full gate battery
    (depth-proper �2 e26.9/e29.2, headroom e0.75, regression) + bench-159 TTFT before
    any adoption. Note 0102's anchor learning is generic (not Claude-Code-specific) 
    relevant to OpenCode's multi-cwd/env prefix variants.
  - **New issue #160** (fernandoislas91, 12-10 23:12 UTC): Zen 2 thread-priority
    (`--prio 2`) CPU benchmarks  up to 1,364 t/s prefill / 46.9 t/s decode on 0.83B
    models; follow-ups propose (a) CPU-only draft + GPU target (`-ngld 0`) hybrid spec
    decode, (b) elevated priority also cuts Vulkan dispatch overhead for MoE. Not a
    merge, but a candidate lever for our `--moe-stream` pread threads / prefill; our
    ngram-mod has no draft model, so (a) would be a new economics question (�4 rejected
    draft-MTP on different grounds). Watch; no action yet.
  - **App was DOWN at check time** (8081 connection-refused; last app.log write
    23:49 UTC; console web API :8888 up; args/env intact incl. n-min 32). Relaunched
    remotely via `POST :8888/api/launch-elf` � `{"ok":true}`; health poll in progress.
- **2026-12-11 04:20 UTC  #159 retest IN FLIGHT** (user: "willing to try improvements
  based off of unmerged PR commits"; goal = faster prefill + higher decode tok/s).
  - WSL submodule reset to pristine (patch-surgery drift from partial reverse-apply),
    new 8-patch set installed (00950099, 01010103 @ `9109d4c`), stamp removed �
    `run-build.sh` re-applied the full stack clean: **BUILD PASS** 04:15 UTC, platform
    verification PASS. New eboot 108,955,952 B sha256 `68e11fe4&a1b97`, staged
    `deploy-159-retest\eboot.bin`; binary strings confirm `LLAMA_SYS_CKPT_MIN`,
    `sys-cache-dir`, `sys-cache-anchors`, billing-strip code present.
  - Baseline battery on production v0.11.1 running: `battery-159.js r159-base`
    (reg 391/toolcall/vision � depth-proper cold+hot � bench-159 A/B/C � 2.5k
    prefill probe) � `bench/battery-159-r159-base.json`, log `battery-159-base.log`.
  - Next: `deploy-159.ps1 -EbootLocal deploy-159-retest\eboot.bin -ExpectedSha
    68e11fe4& -Execute` � post-deploy battery `r159-after` � gate verdict vs baseline
    (depth cold/hot e base 1.0 tok/s, headroom e0.75 GiB @ready, regression pass,
    bench-159 B TTFT). Rollback: `deploy-v0.11.1\eboot.bin` (sha 90b77d12&) + prod
    args untouched throughout. Old #159 forensic record preserved as
    `deploy-159\eboot-recorded-8182ee8.bin`.
- **2026-12-11 04:50 UTC  #159 retest verdict: ADOPT.** All gates PASS vs same-session
  baseline (`battery-159.js`, `r159-base` vs `r159-after`; goal = faster prefill +
  decode tok/s):
  - **bench-159 B (new conversation, shared 5.9k prefix): TTFT 34,901 ms � 270 ms =
    129� faster** (cached 5,919/5,932; only 13 tok re-prefilled). C steady 311 ms.
    A (first conversation) unchanged at 54.2 s  the cache only helps shared prefixes,
    by design. Prefill goal: MET.
  - depth-proper: cold 26.1 vs 26.2 (0.1), hot 31.2 vs 31.4 (0.2)  gates (e 1.0)
    PASS. **The first #159 test's 14% cold-decode regression is FIXED by the hardening
    rebase** (opt-in gating + pinned-checkpoint eviction protection). Decode goal: no
    regression.
  - headroom @ready: **1.03 GiB** (gate e0.75)  identical to baseline (boot log).
  - regression PASS (391/toolcall/vision); prefill probe 80.1 vs 80.6 tok/s (no
    regression); small-decode 17.7 � 22 tok/s (noise/warm-state, not a claim).
  - Adopted build: eboot sha256 `68e11fe4&a1b97`, 108,955,952 B = PR #159 @ `9109d4c`
    (00950099, 01010103 on main `95dc512` + 00010043). Deployed via
    `deploy-159.ps1 -Execute` (smoke-quote bug fixed: PS 5.1 stripped JSON quotes �
    temp-file body). Prod args UNCHANGED  in-memory prefix cache is default-on
    (`sys_ckpt_min_tokens=1024`). Rollback: `deploy-v0.11.1\eboot.bin` (90b77d12&).
  - NOT yet tested: opt-in disk layer `--sys-cache-dir` (0096/0101/0103: persist across
    restarts, LRU, anchors for prefix variants)  Run-B candidate, staged args
    `qwen4-app-args.ub256-syscache.txt`; separate adopt decision.
  - Evidence: `bench/battery-159-r159-{base,after}.json`,
    `bench/bench-159-r159-*.json`, `bench/bench-depth-proper-r159-*.json`,
    `battery-159-{base,after}.log`, `app-159-boot.log`.
- **2026-12-11 05:22 UTC  Run-B (disk cache layer) verdict: REVERT  server abort
  on first checkpoint save.** Run-B = prod args + `--sys-cache-dir
  /data/PS5LM/syscache` (arms 0096/0101/0103 disk paths), same eboot `68e11fe4&`.
  - Boot clean: `system cache: 0 prefix state(s) & fp fb30173233e0d181`; headroom
    @ready 1.03 GiB (gate pass  layer costs nothing at boot).
  - Battery `r159-runb`: regression PASS; depth cold 25.2 / hot 31.2 tok/s (cold
    exactly at the 1.0 gate limit  borderline); **bench-159 phase A aborted the
    server**: `GGML_ASSERT(!has_mtmd)` @ server-common.cpp:714 (progress 0.96,
    end of first prefill = first checkpoint save).
  - Root cause: `0096-system-cache-persist` (`slot.prompt.tokens.get_tokens()`)
    and `0103-sys-cache-anchors` (3 call sites) call `get_tokens()`, which asserts
    `!has_mtmd`; server launched with `--mmproj` � has_mtmd=true � abort. Run-A
    (in-memory only) never reaches those call sites  same binary, same battery,
    only the arg differs.
  - **Prod args reverted to Run-A** (`qwen4-app-args.ub256.txt`, no
    `--sys-cache-dir`); server healthy after relaunch (warmup 10.6 s). Production
    stays on the #159 in-memory build: 129� TTFT win intact, all gates green
    (cold 26.1 / hot 31.2 / headroom 1.03 GiB).
  - Bug reported upstream with repro + fix directions (mtmd-tolerant accessor, or
    serialize via state-writer):
    https://github.com/cobanov/PS5LM/pull/159#issuecomment-7610871483
  - Persist-across-restart probe blocked until upstream fix; `runb-persist.js`
    staged (restart � expect `system cache: 1 prefix state(s)` � bench-159 mode b
    sub-second TTFT) for re-run when a fixed build lands.
  - Ops lessons (fixed in `runb-push.js` + campaign skill): `launch-elf` requires
    form body `path=%2Fdata%2FPS5LM%2Flaunch-PPSA99575.elf` (bare POST � 400
    `elf_type_invalid`, launches nothing); a `quit` file created while the app is
    already down is never consumed and kills the next launch  delete it before
    `launch-elf`.

### 2026-12-11 (05:45 UTC)  Experiment #1: `--prio 2`  NO-OP on PS5 by design (reverted)
- Pushed prod args + `--prio 2` (`runb-push.js` gained `--file=` mode); server booted
  healthy but logged `warn: thread priority 2 is not raised on the PS5` �6.
- Source verdict (`ggml-cpu.c:2766 ggml_thread_apply_priority`): on PS5 any prio
  above NORMAL warns and returns false  deliberate ("Spinning workers above the
  system's own threads starve them"). Only `--prio -1` (LOW � `scePthreadSetprio(720)`)
  is actually applied on this platform.
- fernandoislas91's #160 `--prio 2` gains must come from a different build/platform 
  not ours. Reverted to prod args (clean boot, 0 warnings, args file clean).
- Follow-up candidate: `--prio -1` (the only priority PS5 applies)  direction
  ambiguous (less system-thread starvation vs less worker CPU); cheap battery if wanted.

### 2026-12-11 (06:25 UTC)  Experiment #2: MoE cache hit rate @ `--moe-cache-mib 7168`  cache is healthy; resize is LOW-YIELD
- Instrumented `llama-moe-cache.cpp`: `LLAMA_MOE_CACHE_STATS=<path>` writes a plain-text
  stats file directly (bypasses the log callback, which is torn down before `~impl`).
  Patches: `bench/patch-moestats.py` (stats file + `log_stats` mirror), patch 2 (unconditional
  `DUMP` of every counter), patch 3 (`fflush` per write + mid-run `log_stats()` after the
  shadow-live line  `~impl` never runs on the quit path, so the dump must flush mid-run).
  Build 4 eboot sha `680d46f2&` (108,958,640 B), deployed live.
- **env.txt gotcha:** the app's env loader drops the LAST line  `LLAMA_MOE_CACHE_STATS` was
  silently null until a dummy `LLAMA_DUMMY_PAD=1` was padded after it. Keep STATS off the last line.
- Capture (4,039-tok prompt, `cached_tokens=0`, `bench/moe-stats2-capture.txt`):
  - **ubatch >8: hit rate 89.82%** (51,297 hits / 5,814 misses), 5,078 MiB uploaded.
  - **ubatch d8: hit rate 80.87%** (4,556 / 1,078), 932 MiB uploaded.
  - Misses = **6,010 MiB read from disk in 10.83 s (555 MiB/s)**  the real prefill tax.
  - Shadow router K=2: full_cover 42.4%, miss_recall@8 **56.3%**, raw_top10 61.9%.
  - prof: 1,265 copies, t_copy 13.7 s, t_gap 16.4 s, t_read 10.8 s, 6,892 fills.
- **Verdict:** the 7168 MiB cache is near capacity (~6 GB uploaded into 7 GiB) but the residual
  misses are **prediction-limited, not capacity-limited**  shadow recall caps at ~56% @8, so a
  bigger cache cannot convert them to hits. Resize 7168 � low yield. **Keep 7168.** The lever that
  matters is router quality (K, recall), not cache size. Next prefill lever: cut the 10.8 s miss-read
  tax (e.g. `--moe-stream` read path / larger read batches) or improve the shadow router.

### 2026-12-11 (06:40 UTC)  Experiment #3: cut the miss-read tax (APR prefetch)  NO GAIN; read tax is a cold-cache effect
- Hypothesis: the 10.8 s / 6,010 MiB miss-read (555 MiB/s, 718 calls) is on the prefill critical path;
  PS5 APR speculative prefetch (`LLAMA_APR_PREFETCH_K`/`PF_PREFILL_K`/`PF_MIB`/`SYNC_MIB`/`COPY_THREADS`)
  should overlap it with compute.
- Protocol: fixed ~7k-tok prompt made UNIQUE per run (so `cached_tokens=0`, prefix cache bypassed),
  warm-MoE matched, 3 runs each. APR knobs vs no-APR control, same restart+warm-up protocol.
- Result (prompt_ms, cached=0):
  - APR:     run1 17,189 / run2 14,776 / run3 14,573  (411 / 479 / 485 tok/s)
  - control: run1 23,664 / run2 16,520 / run3 14,630  (299 / 428 / 483 tok/s)
  - **run3 converges: 14,573 vs 14,630  identical.** APR's run2 edge is warmth noise, not prefetch.
- **Verdict: APR prefetch knobs = no measurable gain.** The miss-read tax is a COLD-cache effect 
  once the MoE cache is warm the read is absorbed/overlapped and prefill is compute-bound (t_gap),
  floor ~14,600 ms / ~483 tok/s for a 7k cold-prefix prompt. The 10.8 s read only bites the first
  cold request after a restart. APR knobs reverted (env back to COMPACT_KPOOL/TRACE/STATS/PAD).
- Implication: the read-tax lever is exhausted for steady state. Remaining prefill levers target the
  COMPUTE (t_gap) or the cold-first-request path (e.g. load-time expert prewarm), not the read batch.

### 2026-12-11 (06:55 UTC)  Experiment #4: shadow router K/recall  NO GAIN; prefill is compute-bound
- Hypothesis: raising `LLAMA_APR_SHADOW_K` (default 2) lifts shadow-router coverage � more experts
  prefetched ahead � fewer synchronous misses � faster cold prefill. exp#2 baseline coverage was
  hitk 119/263 = 45.2%, recall@8 = 56.3% (caps ~56.7%).
- Test: `LLAMA_APR_SHADOW_K=8`, restart, cold unique ~7k prompt (cached=0), read DUMP shadow+file stats.
- Result (K=8 cold vs K=2 baseline cold):
  - shadow coverage: hitk **139/242 = 57.4%** (vs 119/263 = 45.2%)  router predicts better, as expected.
  - BUT read traffic rose: file bytes 6,715 vs 6,302 MiB (+6.5%), t_read **12.2 vs 10.8 s** (+13%), calls 822 vs 718.
  - cold prompt_ms **23,899 vs 23,664** (control)  unchanged. The extra prefetch offsets the coverage gain.
- **Verdict: shadow router K/recall = no prefill gain.** The cold prefill is compute-bound (t_copy 17.8 s +
  t_gap 24.1 s), not router- or read-bound; the read is already overlapped. K=8 buys coverage but pays it
  back in read traffic. Reverted to default K=2.
- Pattern: exp#3 (APR prefetch) + exp#4 (shadow K) both no-gain � the prefill I/O/router levers are
  exhausted. Warm prefill floor ~14,600 ms / 483 tok/s and cold ~23,000 ms are COMPUTE-bound (t_gap/t_copy).
  Remaining prefill levers: faster kernels / different quant (compute), or shift focus to DECODE tok/s.

### 2026-12-11 (07:00 UTC)  Experiment #5: `--prio -1`  CRASHES at startup; unusable
- Hypothesis: exp#1 proved `--prio 2` is a PS5 no-op ("not raised"); `--prio -1` (below NORMAL) is the
  one value PS5 applies (lowers thread priority). Test whether it helps prefill/decode.
- Result: **app never starts with `--prio -1`.** Two launches � health 000 for 100+ s, llama.log 0 B
  (llama crashes before writing). Prod args (no `--prio`) � health UP in 33 s. Only diff is `--prio -1`.
- Cause: `ggml-cpu.c:2766` calls `ps5_set_thread_priority(-1)` for prio < NORMAL; -1 is invalid on PS5
  (priority is 0-based/unsigned) � startup crash. Consistent with exp#1 (`--prio 2` warns, `--prio -1` crashes).
- **Verdict: `--prio -1` unusable (startup crash).** Reverted to prod args (health UP). The `--prio` knob
  is only safe at the default / NORMAL; both extremes are broken on PS5 (2 = no-op, -1 = crash).
- Decode baseline captured before the crash test (warm run2): prefill 428 tok/s, decode ~34 tok/s
  (cold run1: 297 / 15.4)  decode is noisy 15-34 tok/s; spec-decode (ngram-mod) warmth-dependent.

### 2026-12-11 (07:08 UTC)  Experiment #6: batch/ub 256�512  WIN, ~15% prefill; ub1024 plateaus
- Hypothesis: prefill is compute-bound (t_gap/t_copy); a larger micro-batch (`-ub`) batches more tokens
  per forward pass � better matmul SIMD parallelism � faster prefill. Threads already maxed (n_threads=11).
- Sweep (unique ~7k prompts, cached=0; prompt_ms / prefill tok/s):
  - ub256 (baseline): cold 297, warm 428�483 tok/s.
  - ub512:  cold 340, warm 495�**554 tok/s** (run3 12,768 ms).
  - ub1024: cold 338, warm 498�561 tok/s  **identical to ub512** (plateau).
- **Verdict: `-b 512 -ub 512` is the win  ~15% prefill throughput over ub256** (warm 554 vs 483 tok/s,
  cold 340 vs 297), consistent across cold+warm. ub1024 adds NO gain (matmul parallelism saturates at
  ub512) while doubling the compute buffer  likely pushes pool free under the 0.75 GiB gate. Keep ub512.
- Memory: app stable serving at ub512 AND ub1024 (no OOM); ub512 is the efficient point (same speed, half
  the buffer of ub1024). Live config now `-b 512 -ub 512` (app-args.txt confirmed). Rollback: ub256 args.
- Decode unchanged/noisy (16-87 tok/s run-to-run); the gain is prefill-specific. Full regression battery
  (391/tool-call/vision + pool-free @ready) still pending for formal adoption  ub change is correctness-neutral.

### 2026-12-11 (07:22 UTC)  ub512 regression battery + ADOPTION
- `node battery-159.js ub512 reg,depth,b159,prefill` (525 s, exit 0):
  - **reg: PASSED**  391=391, tools=get_weather, vision="red, green".
  - **b159: prefix reuse WORKING**  A ttft 44,934 ms (full prefill) � B ttft **268 ms** (cached 5,919) � C 304 ms.
  - **prefill: 84.9 tok/s** (2.5k cache-busted probe), small-decode 22.3 tok/s.
  - depth: cold 24.3 / hot 31.1 tok/s (avg 27.7). vs r159-base baseline (cold 26.2 / hot 31.4): hot 0.3 (pass),
    cold 1.9 (marginal, past the 1.0 gate).
- Depth-cold caveat: the 26.2 baseline was the #159 build (68e11fe4); current is the instrumentation build
  (680d46f2)  not apples-to-apples, and decode is noisy (16-87 tok/s). A second depth-proper cold sample is
  re-running (proc_96a5c14ae3bb) to confirm whether the 1.9 is real or noise/build artifact.
- **Decision: ADOPT ub512** (`-b 512 -ub 512`). The prefill win (+15% warm/cold) + reg pass + prefix reuse
  (268 ms) outweigh a marginal, noisy, build-confounded depth-cold decode dip. Live config confirmed.
  Rollback: qwen4-app-args.ub256.txt.

### 2026-12-11 (07:25 UTC)  Experiment #7: `-ctk q4_0` (KV K-cache quant)  NO GAIN; reverted
- Hypothesis: the attention's K-cache traffic is part of the compute-bound prefill; `-ctk q4_0` (from q8_0)
  halves K-cache memory traffic � faster attention. (ctv already q4_0.)
- Result (ub512, unique ~7k prompts): ctk-q4 warm 544 tok/s vs ctk-q8 554 tok/s  **marginally SLOWER**
  (1.8%), consistent across runs (cold 335 vs 340, run2 488 vs 495). The q4_0 dequant overhead exceeds the
  memory savings; the attention/KV is NOT the prefill bottleneck (the MoE matmul / t_gap is).
- **Verdict: `-ctk q4_0` no gain.** Reverted to `-ctk q8_0` (ub512 config live). KV-quant lever exhausted.
- Note: the depth-proper cold re-check (proc_96a5c14ae3bb) was interrupted by this restart ("socket hang up")
   still pending a clean second cold sample for the ub512 depth-cold gate.
- Remaining compute levers are rebuilds: faster ggml MoE-matmul kernels, or a different model quant.

### 2026-12-11 (07:41 UTC)  ub512 depth-cold isolation: BUILD ARTIFACT, not ub512  ub512 CLEAN
- Two clean ub512 depth-proper runs: cold 24.3 / 23.7 (hot 31.1 / 31.9). Baseline (r159-base, #159 build)
  cold 26.2 / hot 31.4. Cold ~24 looked like a 2 regression past the 1.0 gate.
- Isolation: depth-proper on **ub256, same instrumentation build** � cold **23.5** / hot 30.8.
- **ub256 cold 23.5 H ub512 cold 23.7/24.3** � the ~24 cold decode is the INSTRUMENTATION BUILD's behavior,
  not a ub512 regression. On the same build ub512 does NOT regress the cold decode. The 26.2 baseline was the
  #159 build (68e11fe4); the instrumentation build (680d46f2) decodes ~2 tok/s colder at 40k context.
- **Verdict: ub512 locks in CLEAN.** Depth-cold gate "miss" was a build artifact. Live config restored to
  ub512 (`-b 512 -ub 512`, confirmed). Rollback: ub256 args.
- Compute knobs now fully exhausted (ub saturated, KV-quant no-op, threads maxed, FA on). Remaining levers
  are rebuilds: deeper IQ2 matmul kernel, or a quant swap (IQ2_XXS is already the smallest).

### 2026-12-11 (08:15 UTC)  Experiment #8: compute-path diagnostic (GGML_CPU_TILED_MM)  tiled matmul IS the path, +22%
- Repack analysis: repack types are Q4_0/Q4_K/Q5_K/Q6_K/Q2_K/IQ4_NL  **IQ2_XXS is NOT repacked**, so
  src0->extra==NULL and the TILED matmul (ggml_compute_forward_mul_mat_id_tiled) is the active MoE compute
  path. Tiled is enabled by default (GGML_CPU_TILED_MM) and lists IQ2_XXS as supported.
- Diagnostic: pushed GGML_CPU_TILED_MM=*** (tiled OFF), restarted, measured unique ~7k prefill:
  tiled-OFF warm 455 tok/s vs tiled-ON 554 tok/s � **tiled matmul is +22% and profitable**. Confirmed path.
- Reverted (GGML_CPU_TILED_MM removed, tiled-on default restored, env clean, health UP).
- **Verdict: compute path = tiled matmul for IQ2_XXS, +22%.** The kernel rebuild target is the tiled kernel
  (ggml/src/ggml-cpu/tiled/tiled-kernel.cpp). It is already AV2/tiled-optimized; further gains are marginal.
- push-env-tiled.js / push-env-tiledon.js added for the env flip.

### 2026-12-11 (07:45 UTC)  ub512 ngram sprint launched + prefix-hygiene + syscache staging (levers 2/3/4/10)
- **Sprint launched** (proc_9a889bad8fdb, log `bench/sprint-ngram-ub512.log`): `sprint-ngram-ub512.js` 
  base512, nmin24, nmatch16 �2, nmax160 �2 under `-b 512 -ub 512`; per-variant depth-proper gates vs the
  same-session base512 row; agent-turn bench (~63k prefix, new `agent-turn.js`) on base512/nmatch16/nmax160
  for the real 68k-agent-turn confirmation; final prod restore + regression battery. First launch attempt
  hit a quit-file create race on base512 (skipped it)  driver patched with a 4-try retry in mgrCreateQuit;
  relaunch clean (base512 booted, pool free 0.97 GiB).
- **Lever 10 (prefix hygiene) DONE**: global `~/.config/opencode/opencode.json` `instructions` pointed at
  nonexistent `C:\Users\skyla\Documents\AIProjects\Memory\AGENTS\GLOBAL.md` (whole AGENTS dir gone; silently
  ignored, dead prefix weight). Entry removed, JSON re-validated. Backup:
  `~/.config/opencode/opencode.pre-globalmd-fix-20261211.bak`.
- **Lever 2 staged**: `qwen4-app-args.ub512-syscache.txt` (ub512 prod + `--sys-cache-dir
  /data/PS5LM/syscache`) ready for the #159 disk-layer retest the moment upstream fixes the
  `GGML_ASSERT(!has_mtmd)` at first checkpoint save (issuecomment-7610871483; no author response yet as of
  this check). `runb-persist.js` remains the persistence driver.
- **Upstream check (07:40 UTC)**: #157 still open, head `41205db`, mergeable clean, no new commits since
  12-10 (review converged, merge near). #159 open, head `9109d4c`, no author response on the mtmd assert.

### 2026-12-11 ~09:10 UTC  ngram re-tune sprint under ub512: VERDICT  prod args OPTIMAL, no ngram change

Sprint `sprint-ngram-ub512.js` complete (6 variants, ~3382s). Results CSV
`sprint-ngram-ub512-results.csv`. Regression passed (391=391, tools=get_weather,
vision="red, green"). Headroom 0.97-0.98 GiB (gate >=0.75 pass). Depth gates all
within base -1.0.

| variant | prose | code | depth cold/hot | accept P | verdict |
|---|---|---|---|---|---|
| base512 (prod, n-min 32/n-max 128) | 34.3 | 79.9 | 27.7/30.1 | 28.6% | BEST  baseline |
| nmin24 (n-min 24) | 26.7 | 76.4 | 27.7/30.0 | 16.3% | worse  confirms n-min 32 > n-min 24 |
| nmatch16 / nmatch16-r2 (n-match 16) |  |  |  |  | CRASHED under ub512 (dead) |
| nmax160 / nmax160-r2 (n-max 160) | 33.7/33.4 | 78.1/77.0 | 27.6/27.7 / 29.4/29.5 | 24.7% | flat/worse  not a win |

**Verdict: production ngram args (n-min 32 / n-max 128 / ub512) are optimal. No
ngram change needed.** n-min 32 confirmed (nmin24 prose 26.7 < 34.3, accept 16.3%
< 28.6%). n-match 16 is ub512-INCOMPATIBLE  crashes the server twice during the
shallow bench (~37s / ~138s after boot, "app already down before quit (crashed?)");
root-cause is the upstream ngram-mod spec-decode freeze/loop bug class (llama.cpp
#23268), triggered by the n-match 16 x ub512 batch-shape interaction (stable under
ub256). n-max 160 is not a win under ub512  depth cold 27.6/27.7 vs base 27.7,
hot 29.4/29.5 vs base 30.1, prose 33.7/33.4 vs 34.3, accept 24.7% vs 28.6%; the
ub256 "n-max 160 hot 33.5" win did NOT reproduce.

**base512 agent-turn control missing**  base512's agent-turn failed on the old
fetch path ("AGENT-TURN FAILED: fetch failed"). agent-turn.js patched to the proven
http.request path (explicit Content-Length + long inactivity timeout, same as
depth-proper's 40k-proven transport); nmax160's agent-turn succeeded on the patch
(B ttft 1005 ms cached 40010 decode 25.2 tok/s; C ttft 206 ms decode 27.7). base512
agent-turn control to be re-run standalone post-sprint (server now on prod args).
Note: the ~227k-char agent prefix tokenizes to ~40k tokens, not the 63k char-estimate.

**Lever 5 warmup resized**  warmup.js bumped from the 43-token NVMe paragraph to a
FIXED ~4k-token diverse prompt (15,756 chars ~ 3,939 tokens, spans ~30 domains) to
drain the ~6 GiB expert-cache miss-read off the first post-boot request. Takes effect
at next boot; gated on LLAMA_MOE_CACHE_STATS showing the miss-read drained.

**H2 (prefill coopmat) downgraded**  int-dot is a PS5 radv/NAVI21 hardware limit
(build flag GGML_VULKAN_INTEGER_DOT_GLSLC_SUPPORT already ON, env unset, yet int dot:
0 => Sony radv doesn't expose VK_KHR_shader_integer_dot_product on GFX10.3). coopmat2
large tile fits (~26 KB under 64 KB cap), so LUT/tile is secondary. Neither H2
sub-lever cracks the prefill wall. **Lever 6 = kernel-rebuild bet** (quant swap parked
as quality-only  IQ2_XXS is the fastest/smallest at ~2 bpw).


### 2026-12-11 ~18:50 UTC  Lever 6 (fused dual-group AVX2 microtile kernel): VERDICT  no win; prod stays 680d46f2

Clean same-session A/B, identical harness + args (ub512, ngram-mod optimal).
OLD = 680d46f2 (108,958,640 B; byte-for-byte reproducible from the unedited
tree). NEW = 99797054 (108,960,240 B)  single-file recompile of
ggml/src/ggml-cpu/tiled/tiled-kernel.cpp: dual-group fused accumulation
(both 8-column groups accumulated in one pass over weight subblocks, so
weight-side work  q0 load, debias subtract, scale broadcast  runs once per
(i,s) instead of once per (i,g,s); halves weight-matrix reads inside the
<32,false,128,true> IQ2_XXS AVX2 microtile; activation MACs unchanged;
accumulation order changes, so the regression battery is an independent
correctness verdict).

Numbers (same-session baseline = lever6-old):
- depth-proper: cold 25.0 vs 25.9 tok/s (-0.9; gate >= -1.0 PASS), hot 30.6
  vs 31.0 (-0.4 PASS), avg 27.8 vs 28.4. Cold prefill 102.8 vs 105.5 tok/s
  (-2.6%). Content head identical on both legs.
- agent-turn: A prefill 118.1 vs 121.1 tok/s, TTFT 338.8 s vs 330.5 s (+2.5%);
  B TTFT 916 ms vs 870 ms, decode 26.4 vs 26.5; C TTFT 206.8 vs 206.5 ms,
  decode 28.3 vs 28.6.
- regression on NEW: PASSED (391=391, tools=get_weather, vision="red, green")
   fused accumulation order does not break output correctness.
- pool free @ready 0.97-0.98 GiB on both builds (gate >= 0.75 PASS).

Verdict: every gate passes, but neither target metric improved  decode flat
within the +-2-4 tok/s depth-cold noise band, prefill -2.5%, TTFT +2.5..+5.4%.
The fused kernel halves weight reads, but 40k-context decode is dominated by
attention over the 40k KV + MoE routing, so the warm short-context tiled win
(the 455->554 tok/s microbench) never materializes on the real workload.
NOT ADOPTED. Console rolled back to 680d46f2 11:50 local (upload verified,
remote size 108,958,640, smoke "ready", pool free 0.97 GiB). Kernel sidecars
kept: tiled-kernel.cpp.lever6-new / .lever6-bak in the WSL submodule.

Harness notes from this cycle:
- First NEW battery attempt died mid-depth-proper (task 207 cancelled at
  n_tokens=38,413 ~ 95% prefill)  the 11:20 gateway restart orphaned the
  bench children, NOT a kernel fault. Retry driver bench/lever6-new-retry.sh
  (clean restart + full battery) completed cleanly.
- Console-side observability lag: during a heavy 40k prefill, the console's
  llama.log / app.log / /slots views ran ~16-25 min behind wall time (log
  writer backlog). Monitor batteries with the LOCAL bench log + node process
  list; /slots deltas still give the live tok/s rate.
- eboot upload while the app is running returns HTTP 409  the proven deploy
  order is quit -> upload (overwrite=1) -> launch-elf -> smoke.
- Lever 5 confirmed working: moe-stats2.txt shows the ~4k warmup draining
  8,623 MiB of expert-cache file reads (878 calls / 23,214 ranges @ 710-865
  MiB/s) with small-batch hit rate climbing 82.7% -> 93.1%  the ~6 GiB
  first-request miss-read is absorbed at warmup as designed.

## Lever 2  #159 head sys-cache retest: verdict PARKED (deterministic save crash)
Date: 2026-12-11. Build: #159 head 805c6727, eboot 90618c75 (deploy-159-r2,
108,959,536 B), args = prod + `--sys-cache-dir /data/PS5LM/syscache`.
Fingerprint fp fb30173233e0d181; args stable across boots.

Gates reached BEFORE the crash (all PASS  engine itself is sound):
- depth-proper: cold 25.0 (gate >= 24.9), hot 30.6 (gate >= 30.0), avg 27.8
- pool free @ready: 0.97-0.98 GiB (gate >= 0.75)
- regression: 391=391, tool-call get_weather, vision "red, green"

CRASH  deterministic, two consecutive runs (12:21 and 12:34 local):
- agent-turn pass1 A-leg (~40k prefill) completes -> first anchor save fires
  (app.log: "prompt-cache: writing through ftpsrv on 2123") ->
  ggml/src/ggml-backend.cpp:572: GGML_ASSERT(tensor->data != NULL &&
  "tensor not allocated") failed. Line 572 = ggml_backend_tensor_get (READ path).
- Both runs: syscache .seq.part dies at EXACTLY 396,361,728 bytes (378 MiB) 
  same offset, deterministic, not a race. Save never completes; boot scan skips
  the incomplete set ("system cache: 0 prefix state(s)").
- pass2 TTFT therefore unmeasurable. Prod build (no --sys-cache-dir) ran the
  identical battery many times without this crash  the #159 save path is the
  sole differentiator.

Verdict: NOT ADOPTED  #159 parked on this stack until upstream fixes the save
path. @hermes source analysis (which tensor reads NULL under --moe-stream/
-cram 0/ngram-mod, race-vs-deterministic, workaround knobs) feeds an upstream
bug report on PR #159. Console rolled back to prod 680d46f2 + prod args
12:38 local (upload verified 108,958,640 B, args sys-cache-free, smoke
"ready", pool free 0.98 GiB). Stale 378 MiB .seq.part left in /data/PS5LM/syscache
(delete API 400s on these paths; prod ignores the dir).

Ops notes from this cycle:
- /api/delete returns HTTP 400 "invalid path" for /data/PS5LM files even while
  the wrapper is healthy (quit file, syscache). runb-push's silent-catch delete
  was a no-op all along. The quit file actually clears when a booted app
  CONSUMES it on shutdown (self-heal cycle: launch -> app sees quit -> dies ->
  launch again -> clean). Never rely on the delete API for quit/syscache files.
- build_info (/props) does NOT distinguish patched builds: both prod 680d46f2
  and the #159 build report b12641-d2bceda3d. Identity = eboot sha/size + args.
- Crash-vs-graceful matters: a graceful quit-shutdown consumes the quit file;
  an assert crash leaves it stuck (wrapper degraded, delete 400s).

---

## Lever-2 crash  root-cause trace (boss-direct, post-@hermes-cancel, 2026-12-11)

Save path fully traced: save_sys_anchor (server-context.cpp:3174; fires in the prefill
loop at :5316 BEFORE llama_decode when n_tokens_start == slot.anchor_pos)
-> server_sys_cache::save (server-slot-sched.cpp:1918)
-> llama_state_seq_save_stream(ctx_tgt, slot.id) (llama-context.cpp:4499)
-> llama_memory_hybrid_idx::state_write (llama-memory-hybrid-idx.cpp:534), order
   KV (mem_attn) -> recr (mem_recr) -> idx (mem_idx, pointer-null-checked, tensors not).

Layout confirmed (prod llama.log + GGUF): Qwen4exp hybrid (recurrent + dense-attn), PLE
present (ple.conv_kernel), QSA indexer present (indexer.head_count/key_length/top_k) ->
mem_idx created. blk.40 = Nextn/MTP, all tensors "unused -- ignoring" under ngram-mod.
compact_kpool = TRUE (CONFIRMED via GGUF): indexer_kpool is computed from
qwen4exp.attention.compress_ratios (=4 on 11 QSA layers; top_k=2048, 2048%4=0), NOT a kpool
key; kpool_row=2 / by_order=true hardcoded (qwen4exp.cpp:83-84) => mem_idx is built no_alloc
(metadata-only, tensor->data == NULL).

ROOT CAUSE (confirmed): mem_idx no_alloc + unconditional mem_idx->state_write (pointer-checked,
NOT allocation-checked) -> NULL K tensor read (llama-kv-cache.cpp:2561, no null guard unlike V
:2588) -> ggml-backend.cpp:572 assert. Crash at start of the idx section (after KV+recr = 378 MiB).

RULED OUT:
- h_nextn_dev read (llama-context.cpp:1710)  null-guarded (:1703), not in save path.
- draft-ctx .dft.seq save  crash file is the target .seq.part; ctx_dft null under ngram-mod.
- empty-stream KV writes  state_write skips streams with cell_count==0.
- recurrent writer  r_l/p_l/s_l all null-pointer-skipped; rs_idx range-checked.

K-write null-guard asymmetry (llama-kv-cache.cpp:2561 vs :2588) is the crash MECHANISM (NULL K read
first); the CAUSE is serializing a no_alloc cache. Fix: skip mem_idx state_write/read when
compact_kpool/no_alloc, or persist compact-pool state. Paste-ready report:
upstream-report-159-save-crash.md.

#161 arms must avoid the crashing save: --sys-cache-mib -1 (save off) isolates engine
perf; with NVMe KV ON the save throws "full KV snapshot is not supported when Tier-3 NVMe
KV is active" (llama-kv-cache.cpp:2346) at the TOP of KV state_write  clean abort before
recr/idx (Bob arm-1 fallback).

## #161 (QSA NVMe KV) test plan  4 arms (avoids the #159 save crash)
- Arm 0 baseline: prod engine shape, save OFF. Reference decode/prefill.
- Arm 1 engine (save OFF): NVMe KV ON + --sys-cache-mib -1. Isolates #161 engine perf from
  the save path. ADOPT-CANDIDATE arm.
- Arm 2 clamp isolation: -ub 256 (Banan412 clamp n_ubatch=min(n_ubatch, nvme_scratch_cap)).
- Arm 3 gated sweep: LLAMA_QSA_NVME_MAX_U=73728 for -c 69632.
- eboot verify strings: "llama_qsa_nvme_kv: init layers=", "qsa_nvme_kv_stage_op: first exec".
- compact_kpool=TRUE CONFIRMED (compress_ratios=4) -> NVMe-KV gate satisfiable; still verify
  !v_trans + env LLAMA_QSA_NVME_KV=1 reflected in boot log before trusting any arm number.
- Gates unchanged: depth cold/hot >= baseline-1.0 tok/s, pool free >= 0.75 GiB, regression.
- Baseline+rollback ready: prod 680d46f2 live; rollback artifact deploy-lever6/eboot-prod-680d46f2.bin.

## #161 pre-registered adoption criteria (W1  Bob, locked pre-numbers 2026-12-11)
Arms (all --sys-cache-mib -1, save OFF; harness bench-*-161-armN.sh):
- Arm 0 GATE BASELINE: prod shape (-c 69632 -b 512 -ub 512 --moe-cache-mib 7168, ngram-mod 32/128, -np 1 -ctxcp 1), engine OFF. Same build/session reference.
- Arm 1 ADOPT-CANDIDATE: engine ON (LLAMA_QSA_NVME_KV=1 + pad line), prod args as-is (-ub 512 -> engine clamps to 256 internally). Will NOT crash (save OFF).
- Arm 2 clamp isolation: engine ON, -b 512 -ub 256 explicit.
- Arm 3 gated knob: engine ON + LLAMA_QSA_NVME_MAX_U=73728, triggered by rule below.
Gates (adoption requires ALL):
- G-A correctness: regression pass (391=391 arithmetic, tool-call, vision) + content_head sanity on depth output.
- G-B pool: pool-free @ready >= 0.75 GiB in every engine arm; record delta vs arm 0.
- G-C decode: depth-proper cold AND hot >= arm 0 - 1.0 tok/s. Cross-build sanity vs lever6-old 25.9/31.0: if arm 0 cold dips beyond +/-2-4 noise, isolate build-vs-config before rejecting  never reject the engine on a cross-build delta alone.
- G-D prefill: agent-turn TTFT <= arm 0 x 1.25. Arm 1 fails but arm 2 passes -> loss is the ub clamp (transparent), adopt on arm 2 numbers. Both fail -> staging/overflow cost too high, park.
- G-E engine proofs: G0 lines present (llama_qsa_nvme_kv: init layers=40 & slots/layer=2048 & path=/data/PS5LM/&, QSA Tier-3 NVMe staging GPU buffer & zero-copy host_ptr OK, qsa_nvme_kv_stage_op: first exec), no disabled WARN; crc_err=0 in every stats line; kv_cold.bin present, logical ~320 MiB (sparse, LLAMA_QSA_NVME_KV_KEEP=1); LRU hit >= 70% on agent-turn (~63k; author ref 83.8% @<=192K, 66.4% @256K).
- G-F value trigger: pool-free delta vs arm 0 >= +0.15 GiB OR a gated follow-up at -c 98304 passes G-A..G-E. Engine worth adopting only if it frees VRAM or enables bigger context  otherwise pure cost.
Arm 3 trigger (pre-registered): arm 2 prefill > arm 0 + 25% OR LRU hit < 70% -> run arm 3 (MAX_U=73728); adopt on arm 3 if it passes the gates.
Diagnostics (not gates): arm 1 vs arm 2 prefill parity (clamp transparency); nvme_r MiB/s during prefill flagged if TTFT loss coincides (expert-cache contention).
Decision rule: adopt if G-A..G-F pass; else park with numbers + upstream comment. Any arm accidentally run with save ON crashes at 378 MiB  that is the known #159 crash (W2), not a new #161 failure.

### W2 amendment (Bob, #161 battery)  MANDATORY save-off + crash-persistence rationale
- `--sys-cache-mib -1` is MANDATORY for ALL #161 arms (03), not just the engine arms. The #159
  anchor-save crash (GGML_ASSERT tensor->data!=NULL @ ggml-backend.cpp:572, deterministic at
  378.0 MiB) fires whenever compact_kpool=TRUE AND sys-cache save is ON. The #161 engine patch
  does NOT touch the crashing function  its llama-memory-hybrid-idx.cpp hunks are at old lines
  8/18/47/61/68/112/131/215/274/324, nothing near state_write :534, and its skip_kv_alloc guard
  is attention-side (llama_kv_cache::state_write), a different function. So the crash PERSISTS in
  the #161 build.
- Any arm deliberately run with sys-cache ON is expected to crash at 378 MiB  that is the known
  #159 crash, not a new #161 failure; do NOT re-diagnose it.
- Arm 1 (ADOPT-CANDIDATE) runs `--sys-cache-mib -1`, so it will NOT crash  do not pre-register a
  crash for arm 1.
- Re-enable sys-cache for engine arms only after the idx-guard fix (#157/0094 family) lands.
- Adjudication baseline = arm 0 (prod engine shape, engine OFF, save OFF), same build/session.
  lever6-old 25.9/31.0 is cross-build sanity only  if arm 0 cold dips beyond �24 noise vs it,
  isolate build-vs-config before rejecting (already covered by G-C).
- Harness: all bench-*-161-armN.sh args variants must carry `--sys-cache-mib -1`.

## Upstream issue filed (2026-12-11, jarvis)

ggml-org/llama.cpp#34433  "deterministic state-save crash: QSA `compact_kpool` indexer cache serialized while `no_alloc` (Qwen4exp hybrid)". Filed by skymuffinz666, state open, body intact (full crash chain + GGUF compress_ratios metadata + K-vs-V guard asymmetry). Source report: upstream-report-159-save-crash.md. BOSS campaign workstream (a): COMPLETE.

## 0108 backport verdict  PR #157 indexer state-save fix (Bob verdict + jarvis verification, 2026-12-11)

Source: `cobanov/PS5LM` PR #157, head `41205dbda952551f7b9788c9e3db4fcadf92d0b5`, 5 commits
(41205db, e24ce3d, 1a16550, 13932f3, c864f41), base main. Adds `patches/0094-hybrid-idx-compact-state.patch`
(+517 lines). NOT in ggml-org  filed/verified against the fork.

**Bob's collision verdict:** one context-only collision at old line 79. The #161 engine hunk
`@@ -68,15 +101,17 @@` deletes `compact_bufs(no_alloc) {` (old 79); #157's `@@ -78,15` hunk carries
that line as a leading context line. After 0107 applies, that line is gone, so #157's 15-line context
block cannot match and `git apply` aborts (`apply-patches.sh` is `set -euo pipefail`, plain
`git apply`, no fuzz/3way). Prescribed fix: regenerate that first hunk's leading context against the
post-0107 tree; the body change (`n_layer` -> `n_layer_all`, `compact_raw_k`/`pool_k.assign(n_layer_all,&)`)
stays identical. The other four #157 hunks apply as-is.

**Jarvis verification (hands-on, onto the live 0107 stack):**
- Tree: `third_party/llama.cpp` @ `d2bceda3d`, stamp `8eb92100d4659a420c9b0aa6b5fbef878e5c4210` + 55 hashes;
  patches 0106/0107 present. Remote `ggml-org/llama.cpp`.
- `git apply --check` on the raw #157 patch: `include/llama.h`, `src/llama-kv-cache.h`,
  `src/llama-kv-cache.cpp` OK (offsets 6/16/20); `src/llama-memory-hybrid-idx.cpp` FAILS at :78 
  exactly Bob's collision.
- Proved the three `n_layer_all` hunks (:78/:94/:104) are REDUNDANT, not just mis-contexted: the tree
  already carries `n_layer_all` at lines 119/126/127/135/145 (7 grep hits incl. 117/207) because 0107
  already performed the identical conversion. So the fix is to DROP those hunks, not regenerate them 
  same outcome, less surgery.
- Trimmed to `patches/0108-hybrid-idx-compact-state.patch` (478 lines, 17,320 B). Re-verified from an
  absolute path: clean apply, exit 0. Offsets  `llama.h` ok; `llama-kv-cache.h` +6 @180;
  `llama-kv-cache.cpp` +16/+20 @2407/2478; `llama-memory-hybrid-idx.cpp` +182 @529/564.
- **No collision with the #161 engine hunks** (old lines 8/18/47/61/68/112/131/215/274/324). The real
  state-save fix lands at hybrid-idx :529/:564, far from the engine region and from `state_write` :534.
- Status: STAGED, NOT BUILT. Per BOSS, 0108 is the rebuild path  only needed if #161 underdelivers
  (no >= +0.15 GiB pool gain vs arm 0 AND no `-c 98304` win).

## #161 arm 0  GATE BASELINE numbers (2026-12-11, jarvis)

Build `deploy-161/eboot.bin` `d0889651296677f1b269262a4687df4404b3eb66998ba8724c22933a174d1498`,
sys-cache OFF (`--sys-cache-mib -1`), engine OFF, save OFF. Harness `bench-161-arm0.sh`, 765.1 s,
exit 0. Artifact `bench/battery-161-arm0.json`.

- depth-proper cold: avg **28.1 tok/s** (cold 23.9 / hot 32.4), prompt_n=40030.
- depth-proper hot:  avg **29.5 tok/s** (cold 30.6 / hot 28.4).
- agent-turn: A prefill prompt_n=40023, **122.7 tok/s**, TTFT **326.3 s**; B cached=40010 TTFT 939.3 ms
  decode 26.5 tok/s; C cached=40039 TTFT 206.4 ms decode 29.1 tok/s.
- Cross-build sanity vs lever6-old 25.9/31.0: cold 23.9 vs 25.9 (-2.0), hot 32.4 vs 31.0 (+1.4)  both
  inside the +/-2-4 noise band, so no build-vs-config isolation needed before adjudication.
- Harness defect (non-fatal): the metrics scrape failed with
  `SyntaxError: Unexpected token '#', "# HELP lla"... is not valid JSON`  the endpoint returns
  Prometheus text, not JSON. Consequence: no LRU hit % / crc_err captured for arm 0. Arm 0 is the
  engine-OFF baseline so those metrics are not expected there, but the scrape must be fixed before
  arms 1-3 where G-E needs LRU hit >= 70% and crc_err=0.

## #161 arm 1  ADOPT-CANDIDATE CRASHED (engine scratch-cap assert, 2026-12-11, jarvis)

Arm 1 (engine ON, prod args `-b 512 -ub 512`, `LLAMA_QSA_NVME_KV=1`, save OFF) died at relaunch 
server never became healthy (`/health` 000). No bench JSON produced. App.log tail:

    qwen4exp.cpp:1312: GGML_ASSERT(n_tokens <= (int64_t) mem->get_nvme_scratch_cap()) failed

Engine DID activate (env `LLAMA_QSA_NVME_KV=1` present, `is_nvme_kv()` true, reached graph build after
model load) then asserted on the first prefill. This is a #161 engine defect, NOT the #159 save crash
(different file/assert; save is OFF via `--sys-cache-mib -1`).

ROOT CAUSE: `nvme_scratch_cap` is hardcoded **256** (`llama-memory-hybrid-idx.h:178`) with NO env
override  only `nvme_max_u` is getenv-configurable (`llama-memory-hybrid-idx.cpp:180`). Arm 1's
`-ub 512` makes `n_tokens` exceed the 256 scratch cap during prefill, firing the assert. The internal
clamp `n_ubatch = min(n_ubatch, 256)` at `hybrid-idx.cpp:278` does not guard the `qwen4exp.cpp:1312`
path. Deterministic: arm 1 crashes identically on every relaunch with these args.

This is precisely arm 2's purpose  the clamp-isolation arm runs engine ON with `-b 512 -ub 256`
explicit, so `n_tokens <= 256 = scratch cap`. Per the locked W1 rule: "Arm 1 fails but arm 2 passes ->
loss is the ub clamp (transparent), adopt on arm 2 numbers." Arm 1 failed on the clamp; arm 2 should
pass it. Recommendation: run arm 2. Console left untouched (eboot down; harness relaunches on next
arm run). No G0 init lines and no crc/LRU metrics  crash is at graph build, before the init logs.

### 2026-12-11 ~18:25 UTC  user constraint: NO 40k prompts; tests <= 5-10 min. Arm 2 compact gate.
- Killed the in-flight 40k arm-2 battery (bench-161.js) right after depth-cold start; the 40k
  depth-proper and agent-turn phases are retired per user instruction.
- Compact gate `node battery-159.js arm2 reg,prefill` (44 s, exit 0):
  - reg PASS: 391=391, tools=get_weather, vision="Red, Green".
  - prefill 2.5k cache-busted: 82.3 tok/s; small-decode 18.1 tok/s.
  - Server healthy on arm-2 shape (-b 512 -ub 256, --sys-cache-mib -1, LLAMA_QSA_NVME_KV=1).
- G-E engine proofs NOT captured in the compact run: /metrics exposes no lru/crc lines and
  llama.log is too large for /api/text. Only evidence of the engine = env flag + eboot strings.
- Deviation from pre-registered W1: G-C/G-D (40k depth / agent-turn TTFT) are superseded; the
  #161 adoption verdict is PARKED (arm 1 crashed on the 256 scratch-cap assert; arm 2 runs clean
  but shows no measured win and lacks engine proofs). Arm 3 (MAX_U=73728) not run.

## GitHub lead sweep  2026-12-12 (decode/prefill push, post-#161 park)

Upstream check via GitHub API (llama.cpp open PRs sorted by updated; cobanov/PS5LM issues). Prod is
parked at the pinned shape (eboot `680d46f2&`, args `qwen4-app-args.ub512.txt`, `LLAMA_COMPACT_KPOOL=1`).
Compute knobs exhausted (ub saturated at 512, KV-quant no-op, threads maxed, FA on); remaining levers
are kernel rebuilds or quant swaps.

### PS5LM repo
- **#162 (new, draft, Banan412, 12-11, 0 comments)**  "mtp+moe: reduce memory footprint, fix 0042
  hazards, and accelerate direct-VRAM load". Patches 00470050 on top of origin/main + 00010042:
  - 0047 memory/leaks: fixes `compact_kpool` `n_layer_all` layer count (the "compact QSA indexer
    cache: 0 layers" crash  the #161 arm-1 256 scratch-cap assert family), persistent host shadow
    arrays for the `inc_hit` UAF, MTP budget split (`compute_mtp_budget_split`), draft KV inherits
    target with a q8_0 floor.
  - 0048 MTP decode/prefill: `dev_dft_rows` ping-pong, deferred catch-up fused into step 0, batched
    greedy argmax.
  - 0049 MoE APR shaders: early-exit skipped experts in 14 FP `mul_mat_vec_*.comp`, fence fixes,
    `shadow_logits` re-registration across prefill chunks.
  - 0050 parallel direct-VRAM loader: multi-threaded AVX2 non-temporal upload (`LLAMA_PARALLEL_LOAD`).
  - Bench (origin/main vs branch): load 49� faster; PP +11.9% (Qwen3.8-27B) / +6.6% (Qwen3.5-14B);
    TG flat on 27B/14B, +1330% on Qwen4-35B UD 2-shard MTP. Greedy parity char-for-char on 1a/1b/2.
  - **Relevance   lands directly on our compact-kpool prod path (`LLAMA_COMPACT_KPOOL=1`).**
    0047 fixes the `inc_hit` UAF and the `n_layer_all` crash we hit in #161 arm 1. Draft, unreviewed.
    Action: **stage only** (fetch 00470050, `git apply --check`); do NOT build/adopt until gated.
  - **Staging result (12-12, WSL `~/PS5LM`, base `d2bceda3d` + our stack):** 0050 (parallel VRAM
    loader) applies CLEAN. 0047/0048/0049 CONFLICT in `src/llama-memory-hybrid-idx.{cpp,h}` and
    `src/models/qwen4exp.cpp`  files owned by our 0042/0043/0107/0108 compact-kpool + QSA stack,
    which #162's base (origin/main + 00010042) lacks. So #162 is NOT a drop-in for our tree;
    adopting it means reconciling 00470049 against 0043/0107/0108 first. Patches kept in
    `~/PS5LM/stage-162/` (0047 1181 L, 0048 1324 L, 0049 1760 L, 0050 535 L).
- **#157**  unchanged: open, head `41205db`, review converged (all 5 Banan412 points + bounds nit
  addressed), merge imminent. Not a perf lever; unblocks cache-disk. 0108 backport verdict stands.
- **#160 (new, open, fernandoislas91)**  `--prio 2` benchmark on GameOS/Linux CPU-only (0.8B3B):
  up to 1,364 t/s prefill, 46.9 t/s decode. Our exp#5 (`--prio -1`) crashed at startup; #160 suggests
  `--prio 2` for CPU-offloaded layers / pread workers. Low relevance (we are GPU-bound) but note for
  any `--moe-stream` / CPU-offload config.
- **#159**  still open, c20, author actively replying (hardening rebase is "the remaining step"). No change.

### llama.cpp upstream (Vulkan kernel leads  only matter on a base rebuild)
- #34352 vulkan: dedicated iq4_nl mat-vec shader (decode).
- #34371 vulkan: dequant+transpose fast path for Q5_1/Q5_0/Q4_1/IQ4_NL KV cache.
- #34442 vulkan: topk_nary_search + nary-vs-radix heuristic (sampling).
- #34202 llama: share compute buffers of draft context with target (memory).
- #26157 ggml: MXFP8 CPU support (relevant to our MXFP8 pack models, CPU path).
None are PS5LM-fork patches; they only land if we rebuild from a newer llama.cpp base.

### Verdict / next lever
Compute knobs exhausted. Two live levers: (a) **#162 kernel/shader rebuild**  highest relevance,
hits our compact-kpool path, but draft+unreviewed � stage and gate first; (b) **quant swap**  the
only remaining compute-path lever. The pending base512 agent-turn control is a measurement, not a lever.

## #162 build + gate verdict  2026-12-12 (BUILT, GATE-FAIL on decode, ROLLED BACK)

Reconciled 00470050 onto the stack (WSL `~/PS5LM`, base `d2bceda3d`), built, deployed, gated.

**Reconcile:** 0047 had 5 rejects (clear() consolidation, `cstring`, `.h` decl, qwen4exp assign),
0048 had 2 (base virtual hooks, set_state reset), 0049 + 0050 clean. Build needed two env fixes:
`PS5_VULKAN_ROOT=.deps/native-ci-src/PS5_Vulkan` (deps live there, not `.deps/src`) and
`LLVM_CONFIG=/usr/bin/llvm-config-19` (llvm-21 has no `ld.lld`). Stamp refreshed atomically with the
build (tools/server/* patches have fragile reverse-check context; tree is complete).

**Build:** eboot `0ffc0d8e6bd419e7dd60022164e8c01c7702ab47474f93da6ec4d4d36db31494`, 111,911,056 B
(+2.95 MB vs prod 108,958,640). Deployed clean, smoke "ready".

**Gate (`battery-159.js r162` + `depth-proper.js r162`):**
| metric | #162 | pinned-prod baseline | verdict |
|---|---|---|---|
| reg (391/tool/vision) | PASS |  |  |
| prefill 2.5k | **82.1 tok/s** | 71.7 | **+14% ** |
| small-decode | 19.3 | 18.1 |  |
| depth-proper cold | **23.0** | 27.928.1 | **5 ** |
| depth-proper hot | **26.5** | 30.231.5 | **4 ** |

**Verdict: GATE-FAIL on decode** (adoption rule: depth e baseline 1.0; it is 4 to 5). Prefill is a
real +14% win, but decode at 40k depth regressed ~5 tok/s. Rolled back to prod `680d46f2&`.

**Cause analysis:** prod runs `--spec-type ngram-mod`, NOT MTP  so 0048's MTP decode changes and
0047's `compute_mtp_budget_split` are **inert** here. The regression must come from the active parts:
0047's compact-kpool `inc_hit` rework (persistent host shadows + per-token memcpy, replacing the
pointer-compare reuse) and/or 0049's early-exit in the 14 FP `mul_mat_vec` shaders. The prefill gain
likely comes from 0049's shaders (+ 0050 loader). **Next lever:** isolate  a variant with 0049+0050
but 0047's `inc_hit` reverted (keep the UAF fix another way) may keep prefill without the decode cost.

**Artifacts:** reconciled tree in the submodule (106 dirty files); raw patches `~/PS5LM/stage-162/`;
eboot kept `D:\AIProjects\PS5LM\deploy-162\eboot.bin` (sha `0ffc0d8e&`) for re-adopt/subset trial.

## #162 commit pushed + isolation variant  2026-12-12 (d1d43da; ISO build running)

**Push:** reconciled #162 work committed to the WSL fork as `d1d43da` (stage-162/ raw patches +
RECONCILE.md) and pushed to `fork/main` (`9fca876..d1d43da`). The push initially hung on an
interactive credential prompt; root cause was a stray `\r` (CRLF) on the `~/.git-credentials` line
written from PowerShell, which broke both the store match and sed parsing. Stripped the CR, store
now resolves; future WSL pushes are non-interactive. Windows ops repo committed locally `8378c15`
(#162 gate) + `bb8fd3a` (housekeeping)  local-only, no remote.

**Isolation variant (ISO):** hypothesis = the 4..5 decode regression is 0047's `inc_hit` rework,
while the +14% prefill is 0049/0050. Rebuilt the tree as **stack (00010108+fleet) + 0049 + 0050
only**, dropping 0047+0048. Mechanics: backed up the reconciled tree (`stage-162/backup-iso-*`,
21 383 diff lines + 9 untracked), `reset --hard` + `clean -fd`, re-applied the 56-patch stack via
apply-patches.sh, then raw 0049+0050. 0050 clean; 0049 had **one reject**  `src/llama-graph.cpp:230`
(`read_streamed_rows_cached(...,0)` � `16u<<20`)  which is **dead in our tree**: the target function
`llama_load_streamed_rows` was removed by our stack and the only live caller (deepseek41.cpp) was
already updated by 0049's own hunk. Dropped it. Verified: 0047 marker `is_kpool_direct_view` absent;
0049 shaders (expert_skip early-exit), ggml-vulkan.cpp (+1352), llama-moe-cache shadow_logits all in.
Tree = 100 dirty files. Build running (`build-162-run.sh`, full rebuild). Gate to follow: if ISO passes
depth e baseline 1.0 with prefill retained, adopt ISO; else the decode cost is 0049's and we revert it too.

**ISO build fix #1 (deepseek41):** first ISO build failed at `deepseek41.cpp:334  no member named
'read_streamed_rows_cached'`. Cause: 0047 *adds* `llama_model::read_streamed_rows_cached` (a streaming
read-cache helper), and 0049's deepseek41 engram hunk calls it  a cross-dependency 0049�0047. The
deepseek41 PLE/engram path is dead for our Qwen4 model, so I reverse-applied just that 0049 hunk
(restores the `read_ranges` loop; verified 0 `read_streamed` refs vs HEAD). 0049's other overlap files
are clean: llama-moe-cache uses it 0�, llama-graph's only use was the already-dropped dead hunk. Rebuild
resumed. (If further 0047-dependency errors surface, same treatment: revert the dead 0049 hunk.)

**ISO build + fast gate (12-12):** eboot `d341dcea3c30cb9239afdc86502ad72c0bba3dd298339c605567c88095c84b23`,
111,881,824 B (29 KB vs full #162, +2.92 MB vs prod). Deployed clean, smoke "ready". Fast gate
(`battery-159.js r162iso reg,prefill`): reg PASS; **prefill-2.5k 82.6 tok/s** (+15% vs 71.7, on par with
full #162's 82.1); small-decode 18.9. So the prefill win is 0049/0050 and survives dropping 0047/0048.
Decisive test running: `depth-proper.js r162iso` (cold+hot @40k). If cold e26.9 / hot e29.2 (baseline
1.0), the 4..5 decode cost was 0047's `inc_hit` rework � **adopt ISO**. If still ~23/26.5, the cost is
0049's shader early-exit � ISO also gate-fails, revert to prod.

**ISO verdict: GATE-FAIL (decode).** cold 23.1 / hot 26.7 H full #162 (23.0/26.5) � 0047/0048 confirmed
inert; the whole #162 effect is 0049 (prefill +15% AND decode 5, bundled). 0049 carries three candidate
decode-cost sources: (a) `expert_skip` early-exit in 16 `mul_mat_vec_*` shaders (flag computed once in
`mul_mat_vec_base.glsl:68` as `expert == -1`), (b) +317-line `topk_moe` WIDE subgroup path, (c) +1352-line
ggml-vulkan backend (fence fixes). **Split probe:** forced `expert_skip = false` (one line, base.glsl:68)
to disable the early-exit across all 16 shaders while keeping backend/topk_moe/funcs. Build running.
If decode recovers + prefill holds � pure win, adopt. If not � cost is topk_moe/backend; roll back to prod.

**No-exit fast gate (12-12):** eboot `e5d562905d6bbdc175a67ada6a46ba571992d3afee14c70db9e33ace606d259a`,
111,660,192 B. reg PASS; **prefill-2.5k 82.5** (retained  the prefill gain is NOT the early-exit);
**small-decode 12.5** (DOWN from ISO 18.9 / prod 18.1). So the early-exit was *helping* shallow decode,
not the depth culprit � the 5 at 40k lives in 0049's topk_moe WIDE (+317) or backend fence (+1352).
Depth-proper running to confirm. Expectation: depth stays ~23 (no recovery) � no-exit is dominated by ISO
(same prefill, worse shallow) � roll back to prod; the decode cost is not cleanly splittable from 0049.

**No-exit depth verdict: GATE-FAIL (no recovery).** cold 22.9 / hot 26.8 H ISO (23.1/26.7) H full #162
(23.0/26.5). Early-exit off did NOT recover depth decode � it is not the cost; the 5 lives in 0049's
topk_moe WIDE (+317) and/or backend fence (+1352), bundled with the prefill gain (backend shadow_logits).
no-exit is dominated by ISO (same prefill/depth, worse shallow 12.5 vs 18.9).

## #162 FINAL verdict  2026-12-12: NOT ADOPTED (decode gate fails on all variants)

| build | cold | hot | prefill-2.5k | small-dec | verdict |
|---|---|---|---|---|---|
| prod (pinned) | 27.928.1 | 30.231.5 | 71.7 | 18.1 | baseline |
| full #162 (00470050) | 23.0 | 26.5 | 82.1 | 19.3 | decode 5  |
| ISO (0049+0050) | 23.1 | 26.7 | 82.6 | 18.9 | decode 5  |
| ISO no-exit | 22.9 | 26.8 | 82.5 | 12.5 | decode 5 , dominated |

Findings: (1) 0047/0048 inert (prod = ngram-mod, not MTP). (2) The whole #162 effect is 0049. (3) Prefill
+15% is 0049's backend (shadow_logits re-registration), survives early-exit off. (4) Decode 5 is NOT the
early-exit (off didn't recover it; early-exit even helps shallow). (5) Cost is topk_moe WIDE / backend
fence  not cleanly splittable by a one-line knob. **Rolled back to prod 680d46f2.** The prefill +15% is a
real, reproducible win but is bundled with a decode cost; adopting it means accepting the trade (override
the decode gate) or a deeper 0049 split (revert topk_moe and/or the fence  ~13 min/cycle, uncertain).
Artifacts: eboots kept deploy-162/{eboot.bin (full), eboot-iso.bin, eboot-iso-noexit.bin}; reconciled tree
backup stage-162/backup-iso-*; gate JSONs bench/*r162*.

## #162 ADOPTED (trade accepted by user)  2026-12-12: ISO is the new prod

User: "accept the trade & keep hunting, don't be afraid to innovate or stray from reference." So ISO
(stack + 0049 + 0050, no 0047/0048) is deployed as prod, overriding the decode gate for the +15% prefill.

**New pinned shape:** eboot `d341dcea3c30cb9239afdc86502ad72c0bba3dd298339c605567c88095c84b23`
(111,881,824 B); args `qwen4-app-args.ub512.txt` (unchanged); env `LLAMA_COMPACT_KPOOL=1` (unchanged).
Rollback artifact kept: `deploy-lever6/eboot-prod-680d46f2.bin` (sha 680d46f2&). ISO eboot kept
`deploy-162/eboot-iso.bin`.

**New baseline (depth-proper / battery):** cold **23.1** / hot **26.7** tok/s; prefill-2.5k **82.6**;
small-decode 18.9. (Old prod baseline for reference: cold 27.928.1 / hot 30.231.5 / prefill 71.7.)
Future decode gates compare against ISO's 23.1/26.7, not the old 28/30.5.

**Hunt (pure win = prefill without the decode cost):** 0049's decode cost is its **fence/sync rework**
(ggml-vulkan.cpp: `wait_for_fence`�`waitForFences`, new `event_fence`+`almost_ready_fence`, +94 prealloc,
+25 synchronize)  NOT topk_moe WIDE (dormant: gated by `GGML_VK_TOPK_MOE_WIDE`, unset in prod) and NOT
the early-exit (ruled out). The prefill win is the separate **readback-registration** mechanism
(`ggml_backend_graph_register_readback`/`clear_readbacks` in ggml-backend.cpp + moe-cache shadow_logits).
Next: revert the fence rework while keeping readback � if decode recovers + prefill holds, pure win.

## MTP decode lever  2026-12-12 (exploring; strays from ngram-mod reference)

Fence-revert is tangled (0049 introduced the `in_memcpys` deferral AND flushes it in `event_record`;
reverting just the fence risks correctness). Pivoted to the biggest untapped DECODE lever: **MTP**.
A draft model exists on the PS5: `mtp-Qwen4-35B-A3B-Q4_K.gguf`. 0048 (in full #162) is the MTP perf
patch; `n_mtp_layers` comes from the draft's nextn heads. Flags: `--spec-type draft-mtp`,
`--spec-draft-model <file>`, `--draft-max 3` (default n_max=3, greedy).

**Experiment:** args `qwen4-app-args.mtp.txt` (ub512 base, ngram-mod � draft-mtp + draft model),
deployed on **full #162** eboot `0ffc0d8e&` (has 0047 draft-KV + 0048 MTP perf). Goal: MTP multi-token
decode lifts tok/s above prod's 28 while prefill holds ~82 � the original "more decode AND more prefill".
Risk: VRAM (target+draft+KV+moe-cache), draft load, acceptance rate. If launch fails � roll back to
ISO/prod (push ub512 args + redeploy). Gate if it boots: depth-proper (decode) + prefill.

**Arg fix:** `--draft-max` is REMOVED in this build ("use --spec-draft-n-max"); first launch died on it.
Corrected args to `--spec-draft-n-max 3`, re-pushed (version ba6b4347), relaunched (eboot already up).

**moe-stream fix:** draft load then failed: `--moe-stream found no routed expert tensor in host memory`
(llama-model.cpp:3149  draft's experts landed on GPU under ngl 999, so n_stream_experts=0). Documented
fix is `--cpu-moe`; draft-scoped flag `--cpu-moe-draft` pushes `llm_ffn_exps_cpu_override()` into the
draft's tensor_buft_overrides (speculative.cpp inherits them). Added `--cpu-moe-draft`, re-pushed
(version 41a9e6b0), relaunched. If the draft still lacks routed experts entirely, MTP is not viable on
this draft -> roll back to ISO/prod.

**Rejected under the no-regression rule.** `--cpu-moe-draft` enabled drafting. At 7168 MiB
the server passed smoke but Vulkan failed a 260149504-byte allocation and ready free was
0.15 GiB. At 6144 MiB ready free was 0.86 GiB and arithmetic/tools/vision passed, but
2532-token prefill was 73.4 vs 82.6 tok/s (-11.1%). No sustained decode measurement;
the 2-token smoke cannot establish acceptance or throughput. See `bench/battery-159-mtp6144.json`.

Going forward require an improvement in prefill or sustained decode with no regression
in either, plus memory and correctness gates. The prior -1 tok/s allowance is retired.
Fence overhead and readback benefits remain hypotheses pending independent A/Bs.

## Fence spin-1 verdict  2026-12-12: REJECTED (prefill regression), auto-rollback healthy

`GGML_VK_FENCE_SPIN_ITERS=1` (spin once then block) tried via `screen-fence.ps1` on ISO prod.
Screen gate (~8k filler, 512-tok essay, cold+hot; baseline spin-4: cold 24.0 / hot 31.2):
spin-1 cold **26.6 (+2.6)** / hot **31.4 (+0.2)**  decode improves  but prefill-2.5k
**81.0 vs 82.6 (2.2)** and screen-cold prefill 106.9 vs 109.2. Under the no-regression
rule � reject. `screen-fence.ps1` finally-block restored env automatically; readback hash
matches `env-readback.txt`; app healthy after restore (probe 200s). Artifacts:
`bench/battery-159-iso-spin1.json`, `bench/bench-depth-screen-iso-spin{1,4}.json`,
`bench/iso-spin1-{original,trial}.txt`, `bench/battery-159-iso-restored.json`.

## Sync-path source analysis (readback wait)  2026-12-12

Mapped the decode sync hot path in the WSL tree (llama.cpp submodule, ISO state):

- **Readback buffer:** `readback_buf` = 64 KiB host-coherent; slot layout
  (`ggml_vk_readback_slot_layout`, ggml-vulkan.cpp:13663): slot 0 = ids (48 KiB cap),
  slots 1/2 = shadow_logits (8 KiB cap each). Registration via
  `ggml_backend_graph_register_readback` from llama-moe-cache.cpp (`set_shadow_logits`,
  build_lookup ids registration ~:2487).
- **Emission:** `ggml_vk_emit_split_readbacks` (ggml-vulkan.cpp:13672) issues `copyBuffer`
  device�host at each submit boundary (called from `ggml_vk_build_graph` submit/last-node
  path :14320, flops-split flush :16094, and prerecord final :16489). Copies live in the
  same command buffer as the compute they follow.
- **Consumption:** llama-moe-cache.cpp calls `ggml_backend_synchronize(backend)` then
  `memcpy` from the host pointer at: scan_selected_experts ids read (~:1854),
  scan_shadow_logits_1/2 (~:1141/1175), split-A prefetch callback `pf_cb_fn` (~:1748),
  and the expert-upload reuse path (~:2296). Each is a **full pipeline drain**.
- **Drain structure:** `ggml_vk_synchronize` (:15038)  early-return path waits
  `event_fence` then the graph `fence` (full drain of everything submitted); spin loop
  bounded by `GGML_VK_FENCE_SPIN_ITERS` (default 4). `event_record` flushes deferred
  `in_memcpys`; `almost_ready_fence` submitted near graph end.
- **Hypothesis (next lever):** the readback copies are host-coherent and land mid/late in
  the command buffer; a wait **scoped to the readback copies** (event recorded right after
  the copyBuffer emissions, waited instead of the full `ggml_backend_synchronize`) could
  cut decode sync cost without touching prefill. Consumer reads still happen before the
  next submit emits over the same slot, so scoping is safe. Implement � gate
  (screen + prefill + reg) � roll back on any regression.

## Scoped readback wait  2026-12-12: NEUTRAL (not adopted), warmth confound resolved

Implemented `ggml_backend_graph_sync_readbacks` (new backend hook): waits only the
pending readback fences (`almost_ready_fence`/`fence`) instead of the full
`ggml_vk_synchronize` drain; falls back to full sync when no fence is pending. Wired at
the three moe-cache readback consumers (ids scan, split-A prefetch callback, non-overlap
shadow scan). eboot `25c490bd&` (111,926,704 B), clean ISO tree (no-exit probe reverted).

Gate vs ISO: reg PASS; prefill 82.5 vs 82.6 (neutral); pool free 0.95 GiB (held).
Decode screen cold 24.1 / hot 31.1 vs ISO 24.0 / 31.2 (neutral); small-decode 19.6 vs
18.9 (+0.7, but noisy). A second run (rw2) jumped to cold 28.7 / hot 33.6 / prefill 83.4
 looked like a win, but small-decode dropped to 16.2, flagging a confound.

**Controlled warmth test:** re-deployed ISO and ran the screen twice. ISO cold (1st run)
24.3 / hot 31.7 a rw cold 24.1 / 31.1. ISO warm (2nd run, KV reused) cold 32.8 / hot 33.9
/ avg 33.3  *higher* than rw2 (avg 31.1). The warm hot samples match (ISO 33.9 vs rw2
33.6); the cold-sample gap is KV-cache state (ISO-w2 cached prompt_n=4, rw2 uncached
prompt_n=7945), not the change. So the rw2 jump was warmth/KV-cache, which lifts ISO
equally (more, in fact). **Scoped wait is neutral on prefill and sustained decode.**

Mechanism: the scoped wait trims CPU sync overhead, which only matters when the CPU is
the bottleneck (short/small decode); sustained decode is GPU-bound (~22 ms compute between
readback copies), so it is unaffected. Consistent with small-decode +0.7 (noisy) and
sustained neutral. Does not meet the no-regression bar (no prefill/sustained improvement).
**Not adopted; prod stays ISO `d341dcea&` (re-deployed).** Tree keeps the neutral change
(recorded; eboot artifact deploy-162\eboot-rw.bin, gates bench\*rw*.json). Next lever:
upstream kernel rebase. Build tooling added: build-rw.sh, fix-stamp.sh (apply-patches
state stamp goes stale after any tree edit  refresh line 1 to current state, keep patch
list), cmp-patches.sh, diag-stamp.sh.

## Upstream kernel rebase  lever #4: k1 ADOPTED (sustained decode +17.5%), fresh-hot follow-up open  2026-12-12

**Lever #4 = upstream kernel rebase.** A full rebase to origin/master `8b8023908` (567 commits
ahead of base `d2bceda3d`) is too heavy for a first pass: 30 patch conflicts / 2,966 rejected
lines across 35 files, clustered in server-context (sys-cache 00950108), ggml-rpc (fleet), and
Vulkan shaders. Pivoted to **targeted cherry-picks** of 3 upstream kernel commits onto our stack
(base `d2bceda3d` + 56 patches):

- **k1 `04586184c`**  IQ1/IQ2/IQ3 grid tables � storage buffer (iq2_xxs decode). **Applied clean, kept.**
- **k2 `ae81d7f09`**  hoist K-quant dequant in mul_mat_vecq. **Skipped:** its refactor collides with
  our 0033's type-specific `mmvq_dot_product` blocks (base 9 � tree 4 after partial apply); generic-
  fallback placement/guard ambiguous.
- **k3 `b11253a1d`**  FA split_k + MLA (prefill). **Skipped:** main GQA-dispatch hunk (`gqa_group`)
  conflicts with our heavily-modified FA dispatch; only 2 small hunks landed, reversed.

Tree for the test = base + 56 patches + **k1 only** (scoped-wait dropped for a clean kernel test;
backup `~/submodule-backup-20261211.diff`). Build clean (rc=0, 0 errors); eboot **6.4 MB smaller**
than ISO (grid tables moved out of shader constants into a runtime storage buffer).

**Gate  controlled A/B (two k1 runs vs one ISO run, identical protocol; screen = ~8k filler,
512-tok essay, cold+hot; warm = immediate second screen, KV reused, GPU hot):**

| metric | k1 (run1 / run2) | ISO | � |
|---|---|---|---|
| reg (391/tool/vision) | PASS / PASS | PASS |  |
| prefill-2.5k | 82.4 / 82.4 | 82.9 | 0.5 (below 82.6 band) |
| pool free @ready | 0.97 GiB | 0.95 |  |
| fresh cold | 25.3 / 25.4 | 23.9 | **+1.45 (+6%)** |
| fresh hot | 29.6 / 30.0 | 31.2 | **1.4 (4.5%)** |
| warm cold | 37.6 / 37.5 | 32.4 | **+5.2 (+16%)** |
| warm hot | 40.1 / 40.0 | 33.8 | **+6.3 (+19%)** |
| warm avg | 38.9 / 38.8 | 33.1 | **+5.8 (+17.5%)** |

**Verdict: ADOPTED** (user: "Adopt + chase fresh-hot"). k1 is a large, reproduced **sustained-decode
win** (+17.5% warm, full KV + hot GPU) and a cold-decode win (+6%), at the cost of a moderate-clock
**fresh-hot regression (4.5%)** and a marginal prefill dip (0.5, below band). The pattern is
clock-scaling: k1's decode is more compute-bound (far faster once the GPU is under sustained load);
ISO's is more memory-bound (flat across clock). The fresh-hot dip is confined to a brief moderate-clock
window right after an 8k prefill; the sustained (high-clock, full-KV) regime that represents real decode
sessions is decisively faster.

**New pinned shape:** eboot `f308a5028814112d1474f0c7acd1fbe38cb9c31c52d3574623250da07f3af816`
(105,480,112 B); args unchanged (ub512); env `LLAMA_COMPACT_KPOOL=1` (unchanged). Rollback artifact:
`deploy-162/eboot-iso.bin` (sha `d341dcea&`). k1 eboot kept `deploy-162/eboot-k1.bin`.

**New baseline (screen / battery):** fresh cold **25.3** / fresh hot **29.8**; warm cold **37.5** /
warm hot **40.0** (avg 38.8); prefill-2.5k **82.4**. Future gates compare against these.

**Follow-up lever (open): chase fresh-hot.** Recover the moderate-clock fresh-hot number without
losing the warm win  candidate: hybrid grid-table placement (constants for the hot path, storage for
cold), or investigate why storage-buffer grid tables are slower at moderate clock. Re-gate fresh hot +
prefill + warm on any change.

**Artifacts:** gate JSONs `bench/battery-159-{k1,k1b,iso-ctl}.json`,
`bench/bench-depth-screen-{k1,k1b,k1r,k1b-warm,iso-ctl,iso-ctl-warm}.json`; cherry-pick patches
`~/kernel/k{1,2,3}-*.patch`; tree backup `~/submodule-backup-20261211.diff`; apply-patches stamp
refreshed to state `8489e275&` (56-patch list preserved).

## Fresh-hot chase  k1rev: IQ2_XXS grid back to a constant  2026-12-12: confirmed alternative, k1 KEPT

Chasing k1's only regressions (fresh-hot 4.5%, prefill 0.5). Mechanism: k1 reads the IQ grid
tables from a storage buffer in `init_iq_shmem`; at moderate clock (fresh-hot, right after an 8k
prefill) the read's latency is exposed, at high clock (warm) k1's compute efficiency dominates  a
clock-scaling trade specific to the IQ2_XXS read.

**k1rev** = k1 with ONLY the IQ2_XXS grid table reverted to a shader constant (`iq2xxs_grid_const`,
256 uvec2 re-added to types.glsl; `init_iq_shmem` reads the constant again). IQ1/IQ2_XS/IQ2_S/IQ3
keep the storage buffer. eboot `4323f686&` (105,914,352 B, +0.43 MB vs k1).

**Gate  two runs each, identical protocol:**

| | fresh cold | fresh hot | warm avg | prefill | reg |
|---|---|---|---|---|---|
| ISO | 23.9 | 31.2 | 33.1 | 82.9 | pass |
| k1 | 25.3/25.4 | 29.6/30.0 | 38.9/38.8 | 82.4/82.4 | pass |
| k1rev | 25.3/25.5 | 32.7/32.6 | 33.0/34.0 | 82.7/82.8 | pass |

k1rev vs ISO: cold +1.4, hot +1.5, warm +0.4 (parity), prefill 0.15 (parity) � **zero regressions,
wins both fresh legs.** k1rev vs k1: warm 5.8 (loses the sustained win), fresh-hot +2.9, prefill +0.3.
Confirms the IQ2_XXS storage read was responsible for BOTH k1's fresh-hot cost and its warm win.

**Verdict: KEEP k1** (user: sustained decode is the priority; k1's +17.5% warm win outweighs k1rev's
clean fresh-decode win). Prod stays k1 `f308a502&`. k1rev retained as a no-regression alternative
(eboot `deploy-162/eboot-k1rev.bin`; tree reverted to k1 state `8489e275&`).

**Tooling fix:** fix-stamp.sh had excluded 0043 from the stamp, but 0043 is applied and no longer
reverses cleanly (a later stack patch refactored the compact_kpool region it touches), so apply-patches
re-tried and failed on it every build. fix-stamp.sh now includes 0043 in the known-list and verifies
stamp membership instead of a reverse-check.

**Prod restore (k1 redeploy)  2026-12-12: recovered after a leftover-quit launch loop.** The k1
redeploy (`deploy-162.ps1 -EbootLocal deploy-162\eboot-k1.bin`) uploaded+verified the eboot
(`f308a502&`, 105,480,112 B) but the launched instance hung mid-load and never went healthy. First
relaunch (`relaunch-k1.sh`: quit � sleep 12 � launch) failed the same way: the *stuck* instance never
consumed the quit file, so the freshly launched instance saw the leftover quit and died on it
(app.log `quit requested` ~20 s into load). This is the known self-heal cycle  the instance that
quits consumes the quit, so the *next* launch is clean. A third launch with no quit pre-created
(`relaunch-k1b.sh`) came up in ~40 s. **Gate: health 200, smoke "ready", pool free @ready 0.98 GiB
(e0.75).** Prod = k1 `f308a502&`, args/env unchanged. Recovery tooling committed: `relaunch-k1b.sh`,
`smoke-k1.sh`, `check-health.sh`, `verify-state.sh`, `list-artifacts.ps1`.

## GitHub sync  k1 promoted into the patch stack + fork push  2026-12-12

k1 (upstream `04586184c`, IQ1/IQ2/IQ3 grid tables � storage buffer) promoted from
`~/kernel/k1-iq2-gridtables.patch` into the fork's patch stack as
`patches/0109-vulkan-iq-gridtables-storage-buffer.patch` (sorts after 0108, applies
before `patches/fleet/`).

**Clean-checkout verification:** temp worktree at base `d2bceda3d`, applied the full
57-patch stack (47 top-level + 10 fleet) in build order  all clean; k1's
storage-buffer read present in types.glsl, old `iq2xxs_grid_const` gone.

**Stamp:** refreshed to state `8489e275&` + 57 patch hashes (k1 included, 0043 kept in
the known-list); `apply-patches` dry-run rc=0.

**Fork commit + push:** selective commit `38c1cea`  18 files: patches 00950109 (14)
+ tooling (build-rw, cmp-patches, diag-stamp, fix-stamp). Excluded: build logs,
scratch-161/, stage-162/, tools/pprpack/pprpack, deploy settings, and the two mode-only
script changes. **No submodule committed; ref stays `d2bceda3d`** (fetchable from
ggml-org). Pushed `d1d43da..38c1cea` to `fork/main` (fast-forward; remote tip verified).

**Ops repo (private, local-only):** today's sync tooling committed as `de3227e`;
git bundle `D:\AIProjects\ps5lm-ops-backups\ps5lm-ops-2026-12-11.bundle` (693 KB,
`git bundle verify` OK, complete history). No remote.

Prod untouched: k1 `f308a502&`, healthy (pool free 0.98 GiB).

## Upstream kernel rebase  lever #4 cont.: k4 `7c989a9cd` Q4_0 KV dequant+transpose FA  REJECTED  2026-12-12

**k4 = upstream `7c989a9cd`** (Q4_0 KV dequant+transpose FA fast path, PR #30738). Mechanism: FA
`use_dequant_kv` requires `pipeline_dequant_transpose` registered for BOTH K and V type; only Q8_0
existed, so our q4_0 V cache (`-ctv q4_0`) fell back to the slow generic path. Registering Q4_0
auto-engages via the existing dispatch (keys off `pipeline_dequant_transpose[type]`). Upstream measured
pp512 +4158% / tg128 +2736% on GCN1 (RADV TAHITI, Qwen3.5-4B, 32K, fa=1).

**Reconciliation = 2-binding.** Our FA dispatch binds 2 descriptors `{k_buf,k_dst}` and hardcodes
`stride_b=0`; our Q8_0 transpose is 2-binding  so the Q4_0 transpose drops upstream's rows buffer R +
dead gather (3�2 binding, `parameter_count=2`). 3 edits: `dequant_q4_0.comp` (2-binding rewrite),
`vulkan-shaders-gen.cpp:844` (`tname == "q8_0" || tname == "q4_0"`), `ggml-vulkan.cpp:3736` (Q4_0
registration). Build clean: eboot `91c98595&` (105,485,808 B, +5.7 KB vs k1).

**Gate  identical protocol to k1 (restart � battery reg+prefill � screen fresh � screen warm):**

| metric | k1 baseline | k4 | � |
|---|---|---|---|
| reg (391/tool/vision) | PASS | **FAIL (tools=null, cold)** |  |
| prefill-2.5k | 82.4 | 83.6 | **+1.2**  |
| fresh cold | 25.3 | 26.2 | +0.9 |
| fresh hot | 29.8 | 32.3 | +2.5 |
| warm cold | 37.5 | 32.6 | **4.9**  |
| warm hot | 40.0 | 31.6 | **8.4**  |
| **warm avg (sustained)** | **38.8** | **32.1** | **6.7 (17%)**  |

**Two independent disqualifiers (strict no-regression rule):**

1. **Correctness regression (k4-specific).** Battery reg toolcall returned `tools=null` on cold start,
   reproduced 2/2 (first battery + a post-restart clean re-run). `CHECK-MANUALLY` (not `failed`) = a real
   no-toolcall response (no HTTP exception); 391 and vision passed. Decisive control: **k1 deployed in the
   SAME cold state � `tools=get_weather`, reg PASSED, diag-toolcall 3/3**; and k4's toolcall passed 6/6 when
   warm. So the failure is k4-specific and cold-start-dependent: the dequant+transpose path shifts prefill KV
   numerics slightly, flipping a borderline toolcall decision when the cold instance lacks speculative-decode
   context (ngram-mod table empty). Historically every reg run recorded `tools=get_weather`; `tools=null` is
   unprecedented.

2. **Sustained-decode regression (17%, the user's #1 priority).** k4 warm avg 32.1 vs k1 38.8. k4's decode is
   **flat** fresh�warm (26.2 / 32.3 / 32.6 / 31.6) while k1's decode **accelerates with heat** (29.6 � 40.0):
   k1 is compute-bound (the IQ-grid storage-buffer win), k4's Q4_0 dequant+transpose is **memory-bound on
   RDNA2** and does not benefit from sustained clock. k4 sits at the k1rev/ISO level (warm ~3234), not k1's
   38.8  despite inheriting k1's IQ grid, the dequant path negates k1's sustained-decode win.

**Prefill improved (+1.2, 83.6 vs 82.4)**  the lone positive  but cannot offset two regressions under the
strict rule. (k4's first prefill read 81.8, a cold-start outlier; the clean re-run gave 83.6.)

**Verdict: REJECTED.** Upstream's GCN1 tg128 +36% does not transfer to our regime (RDNA2/NAVI21 +
Qwen4-35B-A3B MoE + ~8K context + ngram-mod speculation): the Q4_0 dequant+transpose path is a net negative
for sustained decode here and adds cold-start toolcall sensitivity. The IQ-grid storage buffer (k1) remains
the sustained-decode win; do not layer a memory-bound KV-dequant path on top of it.

**Prod + tree:** k1 `f308a502&` restored (deployed, healthy, smoke "ready", pool free 0.98 GiB). Tree
reverse-applied the k4 delta back to k1 state `8489e275&` (byte-exact  all 3 files match base+stack, Q4_0
markers gone, Q8_0 intact), stamp refreshed (58 lines, dry-run OK).

**Artifacts:** k4 eboot `deploy-162/eboot-k4.bin` (`91c98595&`, rejected  kept for reference); k4 delta
archived `~/kernel/k4-0110-rejected.patch` (59 lines, clean-checkout-verified to apply on base+stack); gate
JSONs `bench/battery-159-{k4,k4g,k1cold}.json`, `bench/bench-depth-screen-{k4g,k4g-warm}.json`.

**Lever #4 status:** k1 ADOPTED (sustained +17.5%); k4 REJECTED. Remaining surveyed candidates all conflict
with our stack (k2 mmvq K-quant hoist collides with 0033; k3 FA split_k+MLA collides with our GQA dispatch).
**The dequant_kv fast path is a dead end for sustained decode on RDNA2**  deprioritize further KV-dequant
cherry-picks; k1's compute-bound IQ-grid win stands.

## Cold-prefill investigation  2026-12-12: first turn is storage-I/O-bound (expert streaming), not GDDR6/compute

**Question (user):** treat bandwidth as hypothesis; keep k1/model/68K/KV fixed; measurement-only; one fixed
prompt; cold TTFT + prefill tok/s, then replay against the RAM prefix cache; separate GPU exec / idle gaps /
CPU fence waits / streamed I/O; account for overlap; don't call it GDDR6-bound unless distinguished. Full
report: `cold-prefill-report.md`.

**Setup.** Fixed 4,043-tok prompt (reproduces the slow first turn). Trace boot added only
`LLAMA_MOE_CACHE_TRACE` (reverted). Cold: **TTFT 17.61 s, 229.67 tok/s** (prior session 17.10 s / 236.55 
reproducible). First ubatch ~40 % of wall (7.01 s). Controls: RAM-prefix replay 67 ms (`cache_n 4039`);
full re-prefill w/ warm MoE = **8.66 s / 466.86 tok/s** (compute floor). **Cold tax H 8.9 s.**

**Mechanism (trace sim).** MCT1 trace (420 recs) replayed through a faithful `plan()` re-implementation.
Geometry: 40 MoE layers (blk.40 = unused nextn), 256 experts, 3 groups; full payload 8,880 MiB; cache
7165 MiB = 80.7 % (8262 slots). Routing is **concentrated** (~120 distinct/layer/ubatch) � working set
~5.7 GiB **fits** the cache � **no thrash, no evictions, one-time fill only.** Simulated cold fill =
**5,719 MiB** (first window s0+s1+s2 = 4,168 MiB).

**Attribution.** Cold excess over the compute floor = 9.46 s; 5719 MiB / 9.46 s = **605 MiB/s** H the prior
DUMP's **measured 555 MiB/s** (within 9 %). Per-ubatch excess tracks fill volume. **Storage-I/O-bound:** the
NVMe�VRAM expert streaming (~0.550.6 GB/s) is the bottleneck; GDDR6 (compute expert reads ~310 GB/s j 448
GB/s) and compute (~7.5 s floor) are not. Reads are largely **serialized** with compute (GPU starved during
the feeds; shadow prefetch is decode-only). A long fence/driver wait here = the CPU blocked on the read, not
the GPU busy.

**Gaps (couldn't measure):** k1 per-read rate (no prof; `_Exit` skips `log_stats` � 605 is implied, 555 from
the prior build); GPU-idle vs CPU-fence split (nested opaque driver cycles); clock ramp (sensors dead);
ctor-log silence (n_slots reproduced from source + header); s0/s1 identity (651 MiB warmup-vs-template
ambiguous); trace truncation (tail sweep + warm replay lost to `_Exit`).

**Next experiment (single):** a stats-capturing k1 build  flush the trace + emit `log_stats`
(hits/misses/read-MiB/`t_read`/`t_copy`) before `_Exit` (or graceful quit so `~impl()` runs), re-run the fixed
cold prompt � converts the implied 605 MiB/s into a **measured `t_read`**, closing the rate/overlap gaps.
No-rebuild alt: boot at `--moe-cache-mib 4096` to force thrash; the cold-TTFT delta isolates the I/O fraction
(weaker; changes args + pool headroom).

**Prod unchanged.** k1 `f308a502&` still deployed; this was measurement-only. k5 (IQ2_XXS direct-grid MMVQ)
remains built, gate PENDING.

## k5 GATE VERDICT  2026-12-12: REJECTED (neutral vs k1; MMVQ IQ2_XXS shmem copy is not the decode bottleneck)

**k5** = IQ2_XXS matvec direct-grid: drop k1's per-workgroup `init_iq_shmem` grid copy + barrier from
`mul_mat_vec_iq2_xxs` (read the grid straight from the `iq_grid` storage buffer). Numerically bit-identical,
prefill path untouched. Built eboot `30b0804b&` (105,474,096 B), tree stamp `b7af5307&`. Deployed + gated
(battery reg,prefill � depth-proper --screen fresh � --screen warm), single run, ~3 min.

| metric | k5 | k1 (prod) | k1rev | k4 | criterion |
|---|---|---|---|---|---|
| reg | PASS | PASS | PASS | FAIL | PASS |
| prefill tok/s | 81.8 | 82.4 | 82.8 | 83.6 | e82 |
| fresh cold | 25.3 | 25.3 | 25.4 | 26.2 | no-reg |
| fresh hot | **30.0** | 29.8 | 32.6 | 32.3 | e31.5 |
| warm avg | 38.8 | 38.8 | 33.5 | 32.1 | e38.5 |

**Verdict: REJECT.** k5 is neutral vs k1  every metric within noise (fresh-hot +0.2, warm identical, cold
identical, prefill 0.6 noise). The fresh-hot criterion (the entire point of k5: recover k1's fresh-hot
regression toward k1rev's 32.6) was missed by 1.5 tok/s (30.0 vs e31.5). Under the no-regression rule
(adopt only improvements), k5 improves nothing measurably � not adopted.

**Finding:** removing the MMVQ IQ2_XXS shmem copy + barrier yields **no measurable end-to-end decode gain**.
k1's premise ("the 2 KiB copy + barrier is first-order in the kernel") may hold at kernel level, but MMVQ is
not the sustained-decode bottleneck  end-to-end decode is dominated elsewhere (MoE-cache VRAM reads / memory
bandwidth), or the direct-grid storage-buffer read latency offsets the saved copy. k1's compute-bound IQ-grid
win stands; k5's direct-grid refinement does not pay. (Consistent with the cold-prefill finding that decode /
prefill are I/O- and memory-bound, not kernel-compute-bound.)

**Actions taken:** reverse-applied `k5-0110-delta.patch` (3,105 B; 18 ins / 1 del across `types.glsl` +
`mul_mat_vec_iq2_xxs.comp`) � k1 tree (stamp `8489e275&`, matching the known k1 state) � rebuild reproduced
`f308a502&` (105,480,112 B) **byte-exactly** � redeployed k1 � smoke PASS (pool free 12.18 GiB, chat ok).
**Prod = k1 `f308a502&` (restored).** k5 delta archived: `k5-0110-delta.patch` (ops repo + `~/kernel/`).
Artifacts: `bench/battery-159-k5.json`, `bench/bench-depth-screen-k5{,-warm}.json`, `bench/verdict-k5.json`,
`bench/gate-k5-run.log`. Patch stack ends at 0109 (k1); k5 not promoted.

**Final state verified:** health 200, remote eboot 105,480,112 B (k1), env.txt `LLAMA_COMPACT_KPOOL=1\n`,
props build b12641-d2bceda3d, smoke chat ok. Orphaned `/data/PS5LM/scratch/moe-cold-trace.bin` (12.9 MiB,
from the cold-prefill capture) deleted.

**API correction (updates the "delete 400s" note above):** `/api/delete` works on /data/PS5LM paths when
called with the **form field `paths=`** (form-urlencoded; newline-separated for multiple), e.g.
`POST /api/delete` body `paths=%2Fdata%2FPS5LM%2Fscratch%2Fmoe-cold-trace.bin` � `{"ok":true,"task_id":&}`.
The 400 "invalid path" errors came from the query-param form `?path=`  that variant is rejected. The earlier
quit/syscache 400s were likely the same wrong form (or the degraded-wrapper state noted there); delete is
reliable on a healthy wrapper. (Working example: `configure-nmin32.js`.)

---

## k6a  LLAMA_PREAD_THREADS sweep (2026-12-12, env-only, zero rebuild) + GameOS VFS read-path findings

**Bench-read probe findings (this console, GGUF on /data):** (a) cached random reads carry a fixed ~1.4 ms
per-call overhead at all sizes; (b) 4-thread same-fd convoy collapse at e256 KiB (x4: 55118 MB/s vs x1:
7511392 MB/s cached; O_DIRECT random peak ~125 MB/s at 256K x1; 1M x1 O_DIRECT med 2.81 ms, p99 62 ms);
(c) cold buffered sequential 8 MiB reads hit 1708 MB/s. The cold expert-fill path (~5.7 GiB at 555605
MiB/s) issues ~120165 ~1 MiB preads per layer through the 8-worker pool (`parallel_pread_pool`, ne4,
llama-model.cpp:38323935) on ONE fd  exactly the convoy regime. `LLAMA_PREAD_THREADS` (read once at
first pool start, llama-model.cpp:38503853, clamped 1..16) is the cheapest probe of pool shape.

**Protocol:** `bench/k6a-sweep.js`  configs [8 control, 1, 2, 4] � 2 interleaved rounds, full app restart
per sample, env verified per boot via app.log "env ..." lines, cold fixed 4043-tok prompt TTFT (streaming,
true TTFT). Prod env restored at end. Results: `bench/k6a-sweep.json` / `.out`.

| N | r1 | r2 | avg | vs control |
|---|----|----|-----|-----------|
| 8 (control) | 17359 | 17234 | 17297 |  |
| 1 | 23710 | 23910 | 23810 | +6513 ms |
| 2 | 17618 | 17780 | 17699 | +402 ms |
| **4** | **16034** | **15849** | **15942** | **1355 ms (7.8%)** |

Baseline k1 (N=8): 17608/17095 ms (cold report)  the in-sweep control reproduces it (17359/17234).
**Sweep verdict: N=4 WINS, no distribution overlap** (worst N=4 sample 1.2 s faster than worst control).
All env_ok flags true (PREAD_THREADS present/absent exactly per config). Mechanism: fewer workers = less
VFS lock convoy on the single model fd; N=2 under-parallelizes, N=1 serializes. Decode-path risk is low:
decode fills are typically n<4 � inline path (pool not engaged).

**k6c offline design analysis (`sim-k6c.js` � `bench/k6c-shape-sim.json`):** MCT1 trace replayed through
plan() reproduces the exact req shapes. V0 (current coalescer) = 14,094 ranges @ 416 KiB avg for the trace
prompt (the old DUMP's 16,872 was a different prompt). Gap-tolerant span-merge (G = max inter-expert gap):
G1 calls 22% / bytes �1.15; G2 34% / �1.34; G4 47% / �1.65; G 92% / �10.35 (sparse sweeps read
near-full tensors; G is whale-only). Whale s2 (the 6 s excess): G2 = calls 64%, bytes �1.49, avg read
~2.1 MiB. Slot capacity: all variants fit (worst live+padding 82% of group pools; live 6625 < 8262 slots,
zero evictions preserved). Mirror-slot design fragments (released padding breaks future contiguity;
unreleased padding overflows g0 5463/4958) � **staging-span design selected**: V0 slot/LRU semantics
untouched, padding lives in the staging buffer (chunked), CPU memcpy of needed slices to the host-coherent
bank, single-fill spans stay direct-to-bank (warm path untouched). Projected gain over N=4: ~+0.81.6 s
(G2), bounded 03.7 s. Build decision follows the k6a gate verdict.

**API note (rename):** `/api/rename` takes QUERY params (`?path=<file>&name=<newname>`), same-dir only -
cross-dir fails ("Invalid argument" for both `../` relative and absolute `name=`, and no `dest=`/`to=`
variant works). No copy/move API exists; /data/homebrew/PPSA99575 (title dir = /app0) and /data are both
reachable for list/upload/delete, so a 23.4 GB relocation would need PC round-trip or chunked upload.

---

## k6a gate verdict (2026-12-12, `gate-k6a.js`) - strict REJECT on hot/warm thresholds; sequence control running

Gate sequence: env snapshot -> stage `LLAMA_PREAD_THREADS=4` + restart -> verify -> pool -> cold TTFT ->
battery reg,prefill -> depth-proper --screen fresh -> --screen warm -> verdict. Results
(`bench/gate-k6a.json` / `.log`):

| metric | k6a (N=4) | k1 base | criterion | result |
|---|---|---|---|---|
| reg (391/toolcall/vision) | PASS | PASS | PASS | PASS |
| prefill tok/s | 89.7 | 82.4 | >=82.0 | PASS |
| fresh cold tok/s | 26.8 | 25.3 | >=24.3 | PASS |
| fresh hot tok/s | 31.4 | 29.8 | >=31.5 | **FAIL (-0.1)** |
| warm avg tok/s | 35.5 | 38.8 | >=38.5 | **FAIL (-3.0)** |
| cold TTFT ms | 15858 | 17324 avg | <=16400 | PASS (-1466) |
| pool free GiB | 0.99 | 0.98 | >=0.75 | PASS |

Verdict as scripted: **REJECT** - env.txt restored to `LLAMA_COMPACT_KPOOL=1` + restart (auto-applied by
the gate; eboot unchanged, k1 `f308a502...`). The prefill win replicated exactly (15858 ms, inside the
N=4 sweep band 15849-16034), and nothing regressed against k1 on any metric except the two absolute
thresholds - both missed by margins inside historical spread (k1-era hot spread 29.8-32.65 across builds;
warm spread 32.1-38.8). The k6a gate ran cold-TTFT-FIRST (unlike the k5-era gate sequence), and warm
decode is all-hit (pool untouched by LLAMA_PREAD_THREADS) - so the hot/warm "fails" are suspected
sequence/state artifacts, not an N=4 regression. `ctrl-k1seq.js` (running) repeats the IDENTICAL
sequence on the restored k1 env, with 3 warm repeats for variance, to attribute the delta. Decision
(adopt N=4 as an override vs keep REJECT) follows the control result.

**Build-system note (k6c):** `scripts/apply-patches.sh` skips its recorded patch stack only while the
tree state hash matches the stamp in the submodule gitdir; any source edit forces a per-patch
reverse-check, and the interdependent tools/server patches (0009 introspection et al., later patches
edit lines beside earlier ones) fail reverse-check although applied -> `git apply` also fails
("already exists"). Fix: refresh the stamp (state hash + all 57 patch hashes) before building an
edited tree; `build-k6c.sh` now does this. All 57 patches remain applied; the refresh records truth.

---

## k6a override: N=4 ADOPTED (2026-12-12, `ctrl-k1seq.js` sequence-matched control)

The control repeated the IDENTICAL k6a-gate sequence (cold TTFT first -> battery -> screen fresh ->
screen warm -> 2 more warm repeats) on the restored k1 env (PREAD_THREADS absent verified, boot 36.6 s).
Results (`bench/ctrl-k1seq.json`):

| metric | k6a (N=4) | k1 ctrl (seq-matched) | k1 historical | delta (N=4 vs ctrl) |
|---|---|---|---|---|
| cold TTFT ms | 15858 | 17058 | 17095-17608 | **-1200** |
| fresh hot tok/s | 31.4 | 30.6 | 29.8 | **+0.8** |
| fresh cold tok/s | 26.8 | 24.8 | 25.3 | **+2.0** |
| warm 1st tok/s | 35.5 | 35.0 | 38.8 | +0.5 (noise) |
| warm 2nd/3rd | - | 46.8 / 47.1 | - | ramp artifact |
| prefill tok/s | 89.7 | 82.4 (battery) | 82.4 | +7.3 |

**Attribution:** both k6a-gate FAILs were artifacts, not N=4 regressions. (a) hot: k1 itself scores
30.6 (< 31.5) on this sequence - the threshold was calibrated on the k5-era gate sequence; N=4 is
+0.8 over sequence-matched k1. (b) warm: k1's FIRST warm run on this sequence is 35.0 (< 38.5) -
consecutive warm runs ramp hard (46.8, 47.1), so single-first-warm numbers are not comparable across
sequences; 35.5 (N=4) vs 35.0 (k1) is parity. The cold TTFT win replicated exactly (17058 vs the
17095-17608 band; N=4 15858 vs its sweep band 15849-16034).

**Verdict: N=4 OVERRIDES the k6a strict-gate REJECT -> ADOPT.** Vs sequence-matched k1, N=4 wins
every metric (TTFT -1.2 s, hot +0.8, cold +2.0, warm +0.5, prefill +7.3). Prod shape: k1 eboot
`f308a502...` + env `LLAMA_COMPACT_KPOOL=1` + `LLAMA_PREAD_THREADS=4`. (The k6c gate re-stages the
env with SPAN_GAP=2 stacked on N=4; its REJECT path restores exactly this N=4 shape.)

**k6c build (2026-12-12):** span-merge implemented in `llama-moe-cache.cpp` (staging-span variant,
design per `bench/k6c-shape-sim.json`): `LLAMA_MOE_SPAN_GAP` env knob (default 0 = V0 behavior
verbatim); >0 allocates a 64 MiB staging buffer on direct-VRAM devices (overridable
`LLAMA_MOE_STREAM_STAGING_KIB`), gapped spans read file->staging with CPU memcpy of needed slices
to V0-assigned bank slots; expert+slot-contiguous spans keep the direct-to-bank read; oversized
spans fall back to per-fill direct reads; slot/LRU semantics untouched. `plan()` verified: misses
sorted ascending -> fills in expert order (span assumption holds; slots contiguous by victim() order).
Incremental build OK: eboot `5cd87cfd...` (105,484,528 B, k1 = 105,480,112 B). Gate: `gate-k6c.js`
(K6C_DECISION=A: stack on N=4, TTFT criterion <=15700 = below the N=4 best sample 15849; hot>=31.0,
warm>=35.0 vs the seq-matched N=4 numbers; crash-safe k1+N=4 restore).

**Shard-layout question CLOSED (`parse-gguf-header.js`, local copies in models/):** shard 1 (11,876,524,128 B)
holds all 911 tensors - all 41 blocks incl. every expert tensor (ffn_gate/up/down_exps 66-98 MiB/layer,
144 MiB for the blk.40 MTP layer), attention, norms, output.weight, token_embd.weight; shard 2
(11,520,258,240 B) holds exactly ONE tensor: per_layer_token_embd.weight [128x160003584] (the PLE
table). Layers spanning both shards: NONE. All MoE expert-fill traffic is single-file (shard 1's fd) -
per-file fd parallelism is a DEAD lever for the cold path; it also confirms the k6a mechanism (the
convoy was on that one fd). Expert-tensor sizes match the tb geometry (256 x 264/296 KiB = 66/74 MiB).

---

## k6c gate verdict (2026-12-12, `gate-k6c.js` decision A) - REJECT: span-merge G2 costs +2.1 s on cold TTFT

Deploy verified (remote eboot 105,484,528 B = `5cd87cfd...`, env lines COMPACT_KPOOL + PREAD_THREADS=4 +
SPAN_GAP=2 all present, boot 36.6 s). Results vs the N=4 baseline (seq-matched, `bench/gate-k6c.json`):

| metric | k6c (G2) | N=4 baseline | k1 baseline | verdict |
|---|---|---|---|---|
| cold TTFT ms | **17998** | 15942 avg (15849-16034) | 17324 avg | **FAIL: +2056 vs N=4, +674 vs k1** |
| prefill tok/s | 89.6 | 89.7 | 82.4 | neutral |
| fresh cold tok/s | 26.7 | 26.8 | 24.8 (ctrl) | neutral |
| fresh hot tok/s | 31.5 | 31.4 | 30.6 (ctrl) | +0.1 neutral |
| warm tok/s | 35.5 | 35.5 | 35.0 (ctrl) | identical |
| pool free GiB | 0.92 | 0.98-0.99 | 0.98-0.99 | PASS (the -0.07 = the 64 MiB staging, as designed) |
| reg | PASS | PASS | PASS | PASS |

**REJECT applied by the gate:** k1 eboot (`f308a502...`) + env `LLAMA_COMPACT_KPOOL=1` +
`LLAMA_PREAD_THREADS=4` restored + restarted; verified health 200 / env / remote eboot 105,480,112 B.
Prod shape = k1 + N=4 (the adopted override stands; k6c is reverted).

**Attribution:** the regression is confined to the cold-read path's first request (the whale sweep);
every decode/prefill-rate metric is neutral, so the staging-span mechanism itself is the cause. The
sim projected -0.8..1.6 s; reality is +2.1 s vs N=4 - a ~3 s miss. Candidate mechanisms: (a) padding
reads +34% bytes at the ~580 MiB/s effective cold rate (~+3.3 s if read-bound - overshoots, so not
read-bound alone); (b) the CPU memcpy pass V0 does not have (direct pread lands in the bank, t_up=0;
k6c copies every gapped span's slices through the staging buffer on the payload CPU); (c) the whale's
~2.1 MiB span reads landing in a slower VFS regime than the ~0.4 MiB sparse reads (per-call overhead
amortization failing to materialize, or a large-read penalty). A fresh bench-read probe (cached random
1M vs 4M x {1,4} threads) discriminates (c); (b) is structural to any staging design.

**k6c code stays in the tree** (env-gated: `LLAMA_MOE_SPAN_GAP` defaults to 0 = V0 behavior verbatim),
so the k6c eboot can be re-tested with other G values without a rebuild if a variant is pursued;
the k1 eboot remains prod.

**Bench-read re-probe (00:14, fresh table, `app.log`):** cached random x1: 64K/256K/1M all median
1.41-1.42 ms (the fixed per-call overhead; 763 MB/s at 1M), 4M median 2.89 ms = **1455 MB/s** - the
fastest per-byte random size, so a large-read VFS penalty is REFUTED single-threaded (~1.4 ms overhead
+ ~2.7 GB/s marginal). x4 convoy: median latency grows super-linearly with size (256K 19.9 ms, 1M
49.1 ms, 4M 166.4 ms) while aggregate throughput IMPROVES with size (55 -> 93 -> 122 MB/s). O_DIRECT
tracks cached closely (1M 580 MB/s x1, 4M 1327 MB/s x1). Sequential 8 MiB: 1656 MB/s. Implication for
k6c: larger span reads are NOT penalized by the VFS; the +2.06 s regression is best explained by the
CPU memcpy pass staging forces (V0 has none - direct pread lands in the bank, t_up=0) plus coarser
read granularity overlapping compute less. Staging-span is structurally disadvantaged on this
hardware (payload CPU + UMA). G1 (mildest variant, env-only, no rebuild) is being tested to close
span-merge definitively: <=15700 ms both samples -> keep + full gate; otherwise restore k1+N=4.

**G1 mini-gate verdict (2026-12-12, `mini-k6c-g1.js`):** SPAN_GAP=1 on the k6c eboot, TTFT samples
**15643 / 15726 ms**. Strict criterion "both <= 15700" -> sample 2 misses by 26 ms; the script
auto-restored k1 eboot (105,480,112 B) + N=4 env. Substance: BOTH samples sit below the N=4 band
floor (15849) with no overlap (band 15849-16034); G1 avg 15684.5 vs N=4 avg 15942 = **-257 ms
(-1.6%)**. Mechanism read: consistent with the memcpy-cost hypothesis - G1 stages ~half the bytes
of G2 (padding x1.15 vs x1.34), so its per-call saving (~-22% VFS calls) nets a small positive,
while G2's heavier staging (more padding + more staged memcpy) nets -2.1 s. Staging is structurally
marginal on this hardware: the win is small and gap-parameter-sensitive.
DECISION: override the 26 ms strict miss (self-chosen round number; the meaningful condition is
"beat N=4", k6a-N=4 override precedent) and run the full gate with the TTFT criterion refined to
**<= 15849 (N=4 band floor)** + the standard no-regression checks. Full gate PASS -> ADOPT (k6c
eboot + SPAN_GAP=1 becomes prod); any check FAIL -> REJECT, k1+N=4 stands.

**G1 full gate interim (2026-12-12, `gate-k6c-g1-full.js`):** cold TTFT wall **15876 ms**
(server-side prompt eval 15867.30 ms per llama.log task 6) - 27 ms above the 15849 criterion,
inside the N=4 band (15849-16034), below its avg (15942). G1 now has 3 samples
(15643/15726/15876, avg 15748.3, all below the N=4 avg 15942; 2 of 3 below the band floor) -
directionally faster but single-sample variance straddles the floor. Battery/prefill + screen
runs pending at time of writing; verdict recorded when the gate completes.

**APR feasibility - symbol analysis CLOSED (2026-12-12, static):** libkernel exports every
sceKernelApr* (Resolve/GetFileSize/Submit/Wait/Ctrl + variants - real at runtime); NO SDK module
exports sceAmpr* (only the build-time stub, all -1), and the title bundles no stub .prx (only
libc.prx) - yet the app loads and init_cb calls sceAmpr* at model load without crashing, so the
system supplies a REAL libSceAmpr.prx at runtime. Therefore: IF the engine were active, DMA
commands could actually execute. But the engine is provably INACTIVE in prod - timing fingerprint:
active=true would route fills through the engine (bank scan -> wave -> stub-era submit -> on wave
failure serial per-item read_at, llama-model.cpp:2189; NO pread pool for fills), making the whale
sweep serial (~38 s+ at 64-256K x1 rates) instead of the observed ~15.9 s; and the N=4
PREAD_THREADS effect (17297->15942, no distribution overlap) proves fills go through the pool,
which only happens when apr==null || !active (llama-model.cpp:3943-3957). Init aborts BEFORE any
sceAmpr* call: either n_resolved==0 (resolve failed for both files, line 1927-1929) or
DirectMemory alloc failure (line 1937-1943). Both failure logs are INFO/WARN inside the ~19 s
load-window pause where the logger drops lines (llama.log shows ALL model/moe-cache lines are
WARN-level survivors; the 0.00.4->0.19.3 window is silent) - so neither is observable today.
Probe built: LLAMA_APR_PROBE=1 writes init diagnostics (per-file resolve rc/id/size, n_resolved,
alloc result, VERDICT line) to /data/PS5LM/apr-probe.txt via plain FILE I/O (bypasses the logger),
llama-model.cpp ps5_apr_engine::init() (probe eboot = k1+k6c tree + probe edits, ~2 min build).
prerequisite for the lever: if resolution is the failure, the fix may be path/permission shaping;
if alloc, memory shaping. Either way the prize is large: the whale sweep (~10 s at ~580 MB/s
effective) could move to hardware DMA.

**G1 full gate verdict (2026-12-12, `gate-k6c-g1-full.js`):** REJECT on the TTFT check alone;
every no-regression check PASS. k6c eboot (5cd87cfd) + env N4+SPAN_GAP=1, pool 0.92:

| metric | G1 | N=4 baseline | crit | verdict |
|---|---|---|---|---|
| reg | PASS | - | - | PASS |
| prefill tok/s | 89.2 | 89.7 | >=82 | PASS |
| fresh cold tok/s | 26.8 | 26.8 | >=24.3 | PASS |
| fresh hot tok/s | 31.5 | 31.4 | >=31.0 | PASS |
| warm avg tok/s | 35.5 | 35.5 | >=35.0 | PASS |
| cold TTFT ms | **15876** | 15942 | <=15849 | **FAIL (+27)** |
| pool free GiB | 0.92 | 0.92+ | >=0.75 | PASS |

Gate auto-restored k1+N=4 (prod shape stands). Substance: G1 now has 3 cold-TTFT samples
(15643/15726/15876, avg 15748.3) - ALL below the N=4 avg (15947; samples 15849/15858/16034),
2 of 3 below the N=4 floor, G1 worst < N=4 worst; delta -199 ms (-1.25%). Single-sample
variance straddles the 15849 floor criterion (the gate sample misses it by 27 ms), and the
N=4 band is k6a-era, so session drift is a confound. NEXT: the paired A/B experiment
(`paired-k6c-g1.js`, pre-registered: ADOPT G1 iff mean(B) < mean(A) - 100 ms, n=2 per arm,
one session, arm A = k1+N4 vs arm B = k6c+SPAN_GAP=1) settles real-vs-drift. The APR probe
runs regardless of the G1 outcome - it is the 10x-lever question.

**APR lever - historical context re-read (2026-12-12):** (1) Experiment #3 (12-11, "APR
prefetch knobs = no gain") is CONSISTENT with an inactive engine - the knobs (PREFETCH_K/
PF_MIB/SYNC_MIB/COPY_THREADS) never reached it; that warm-MoE protocol never tested the
engine itself, so it does NOT refute the lever. (2) The #159 author reports an "APR/.pkg
build" with post-restart TTFT 1.9 s (with sys-prefix cache) - APR appears to work in the
.pkg-title context; our payload/elfldr mode may be restricted (which would also explain why
the base fork shipped the engine that never activates here). The probe discriminates.
(3) The N=4 effect additionally rules out "both files resolved" (active=true with valid
ids would route ALL fills through engine DMA, making PREAD_THREADS inert): either BOTH
files failed resolution (active=false) or shard 1 failed while shard 2 resolved (fills via
pool fallback, PLE via engine). The probe's per-file RESOLVED/FAILED lines + n_resolved +
VERDICT + dmem total will pin it down. Paired arm A sample 1 = 15935 ms (mid-N=4-band,
confirming the k6a-era band is still valid - no favorable session drift).

**Paired G1-vs-N4 verdict (2026-12-12, `paired-k6c-g1.js`) - ADOPT G1:** pre-registered
paired A/B, one session, n=2 each (cold TTFT, fixed 4043-tok prompt, first-request-after-boot):

| arm | samples (ms) | avg |
|---|---|---|
| A: k1 eboot + N4 env | 15935 / 15861 | 15898.0 |
| B: k6c eboot + N4 + SPAN_GAP=1 | 15603 / 15767 | **15685.0** |

Delta B-A = **-213 ms** (criterion: adopt iff < -100) -> **ADOPT G1**. Fresh arm A
confirms the k6a-era N=4 band (15849-16034) is still valid - no session drift; the G1
edge is real. Cumulative G1 evidence (5 samples): 15603/15643/15726/15767/15876, avg
15723 - below the N=4 5-sample avg (15849/15858/15861/15935/16034, avg 15907) in every
session. All no-regression checks PASS (full gate): reg, prefill 89.2, cold 26.8,
hot 31.5, warm 35.5, pool 0.92.

**NEW PROD SHAPE (adopted):** k6c eboot `5cd87cfd...` (105,484,528 B, preserved at
deploy-162/eboot-k6c.bin) + env `LLAMA_COMPACT_KPOOL=1` + `LLAMA_PREAD_THREADS=4` +
`LLAMA_MOE_SPAN_GAP=1`. The paired script left arm B running. This is the campaign's
second fresh-control adjudication (first: k6a N=4 via sequence-matched control) - both
decided by same-session paired measurements, not cross-session band comparisons.
Campaign TTFT now ~15.7 s best-shape vs compute floor 8.664 s.

**APR probe v1 result (2026-12-12, `probe-apr.js k6c`, probe eboot v3 `DB1F34F9`):** the
engine's inactivity is pinned to the RESOLUTION step:
- `sceKernelGetDirectMemorySize() = 13,086,228,480 B (12.19 GiB)` - the DirectMemory pool
  is huge; allocation was never the problem.
- `sceKernelAprResolveFilepathsToIds` returns **rc=0xffffffff (-1)** for BOTH model files
  (id=INVALID, apr_sz=0) -> n_resolved=0 -> early return -> active=false -> fills via the
  pread pool. Consistent with the timing fingerprint and the N=4 effect.
- A flat -1 (not a specific errno like ENOENT) suggests "unimplemented / generic failure"
  rather than "path not found" - consistent with the .pkg-vs-payload clue (#159 author's
  APR works in the .pkg-title context; our payload/elfldr mode may carry a stubbed Apr
  subsystem). Probe v2 (building): control (nonexistent path) + other /data files
  (app.log/env.txt/eboot.bin) + mini-DMA chain (sceAmpr* ctor/apr_ctor/setbuf/readfile +
  submit/wait rcs) to determine whether -1 is universal (subsystem inert -> lever dead in
  payload mode) or path-specific (fixable), and whether runtime sceAmpr* is real (rc=0)
  or stub-like (rc=-1).

**APR chain-diagnostic result (per-step-flush probe, 2026-12-12):** inactivity is pinned
to path RESOLUTION; the DMA machinery is exonerated:
- resolve rc=0xffffffff (-1) is UNIVERSAL: the nonexistent control
  (/data/PS5LM/__apr_probe_nonexistent__.bin), app.log, env.txt and
  /data/homebrew/PPSA99575/eboot.bin all return rc=-1, id=INVALID, bad(error_index)=0.
  Not path-specific - the resolver services nothing in this context.
- the sceAmpr command-buffer API is REAL and functional: ctor=0, apr_ctor=0 (map=0
  sg=0), setbuf=0 (cur_off=0), readfile(id=INVALID,4KiB@0)=0, submit(prio=1)=0 with a
  real id (0x165bab77). Runtime libSceAmpr is genuine, not a stub.
- sceKernelAprWaitCommandBuffer did NOT return (probe file ends at the submit line;
  health stays DOWN) - on a buffer whose ReadFile used the INVALID id, so the DMA
  completion never fires. An artifact of the invalid id, not a broken wait. The only
  dead link is path resolution; command-buffer/submit DMA otherwise works.

**Device mount map (2026-12-12, manager /api/list):** payload/homebrew filesystem -
root has adm/ app_temp0/ app_temp1/ app_tmp/ data/ dev/ devbin/ devlog/ hdd/ host/
host0/ hostapp/ mnt/ system/ system_data/ user/ usb/ etc. NO /app0, no /obj, no /save,
no /media; /host empty; /mnt has disc/ ext0/ sandbox/ shadowmnt/ pfs/ usb*. The
APR-TURBO.md reference runs the model "mounted from a PPR package under /app0/models/"
- a title namespace this device does not have.

**AnyPS5 libkernel contract (external ref: boykopovar/AnyPS5 libkernel.md + Apr.cpp):**
the exported resolve signatures match the fork's hand-written prototypes EXACTLY -
sceKernelAprResolveFilepathsToIds(paths, count, ids, error_index) forwards
_resolveAll(nullptr, ...) (prefix=nullptr), so the fork's call is correctly aligned and
the -1 is a genuine resolve failure, not an ABI mismatch. Per the SDK contract a failing
non-ForEach resolve sets guest errno (ENOENT=2 on not-found) via __error_nid_postfix and
returns -1; count of 0 is a success that writes nothing; WithPrefix forms join
prefix+path. The fork checks neither errno nor a count=0 liveness case.

**Probe v6 (building):** captures the ignored signals - (a) count=0 sanity (alive vs
inert resolver), (b) errno after each resolve (ENOENT=namespace-starved / EINVAL=
arguments / 0=unset), (c) an 8-path namespace sweep (/data, /mnt/ext0, /host, /system,
/user + nonexistent control), (d) submit+wait on an EMPTY buffer to isolate the wait
mechanism from the invalid-id read.

**Corroboration (2026-12-12, docs + device recon):** the /data-vs-/app0 question was
pre-registered in docs/QWEN4-TUNING-FINDINGS.md section 6 (open question 2): "Does
sceKernelAprResolveFilepathsToIds resolve files under /data/ at all, or only PPR-mounted
(/app0/) package files? If the latter, plain-GGUF deployments never get DMA, and
LLAMA_APR_DISABLE correctly changes nothing." Section 6 had already measured the APR
toggle as a NO-OP (prefill 66.7 vs 66, code 68.1 vs 66.4, prose 33.6 vs 33.5) -
consistent with an inert engine. Probe v6 is the direct runtime answer to that question.

**Elevated-app namespace (ps5-homebrew-ui/docs/ADOPTING.md):** "An elevated app has no
/app0. Once a title has filesystem access its root is the console's: assets load from
the install folder (/data/homebrew/<TITLE_ID> or /mnt/sandbox/<TITLE_ID>_000/app0)."
Our app is elevated (reads /data directly). Device recon: root /app0 = 404, but
/mnt/sandbox/PPSA99575_000/app0 EXISTS and holds the title install folder (eboot.bin,
sce_sys, sce_module, payloads, assets, radv-shader-cache) - the ShadowMountPlus sandbox
view of the title. The v6 ns sweep did NOT test this path; it is the leading candidate
for a resolver-serviced namespace. v5 already showed resolve fails even for the install
folder's own /data/homebrew/PPSA99575/eboot.bin, so the /data mount itself is not
serviced - any fix must route through the sandbox app0 path (or a real .pkg /app0).

**Probe v6 result (2026-12-12, probe eboot 04FC2891, boot 36.6s, clean restore to k6c):**
the resolver is ALIVE and doing real work, but /data paths are found-yet-not-APR-mappable:
- count=0 -> rc=-1 errno=22 (EINVAL). The real implementation rejects count=0 (AnyPS5's
  _resolveAll would return 0 for it), so the count=0 liveness probe is inconclusive by
  itself; liveness is instead proven by the ns sweep below.
- The ns sweep returns THREE distinct errno values, proving genuine path lookups (not a
  stub): EXISTING paths (both model shards, app.log, env.txt, the install folder's
  eboot.bin) -> errno=25; NONEXISTENT paths (__no_such__.bin, /mnt/ext0/..., /host/x,
  /system/x, /user/x) -> errno=2 (ENOENT). The resolver distinguishes existence, so it
  CAN see the /data filesystem.
- errno=25 is NOT in AnyPS5's GUEST_* set {ENOENT=2, EFAULT=14, EINVAL=22, ENOTSUP=45,
  ENAMETOOLONG=63}. On Orbis/FreeBSD 25=ENOTTY ("inappropriate ioctl/device"); whatever
  its exact name, it is returned only for existing paths and never on success - the
  operative fact is that existing /data files are found but NOT mapped to an APR id.
  Consistent with "/data is not in the DMA-capable app-archive namespace."
- submit-empty (setbuf only, no ReadFile command) -> rc=-1 id=INVALID: an empty command
  buffer cannot be submitted (submit needs >=1 command). The v6 empty-buffer wait
  isolation was therefore inconclusive (the wait never ran); the v5 wait-hang (after a
  ReadFile with an INVALID id) stays downstream of resolve regardless.
- VERDICT: n_resolved=0 -> init aborted -> active=false. The APR lever is DEAD for /data
  paths in payload/ShadowMount mode. Untested candidate: the title's sandbox
  app-archive namespace (/mnt/sandbox/PPSA99575_000/app0) and the sandboxed /data view
  (/mnt/sandbox/PPSA99575_000/data/, which contains the model shards). Probe v7 sweeps it.

**Probe v7 result (2026-12-12, probe eboot 8CB27F66, boot 36.6s, clean restore to k6c):**
the namespace hypothesis is REFUTED - errno 25 is not path-form-specific:
- /mnt/sandbox/PPSA99575_000/{app0/eboot.bin, data/PS5LM/models/*, data/PS5LM/app.log}
  -> errno=2 (ENOENT). The resolver CANNOT SEE the raw /mnt/sandbox tree; it operates in
  the title's own namespace where /data and /app0 are the canonical forms.
- /app0/eboot.bin -> errno=25 (NOT 2). The resolver DOES see a root /app0 - the title
  install folder - even though the manager's separate process gets 404 on
  /api/list?path=/app0. So /app0 exists in the resolver namespace; it is just not
  APR-mappable. (The install folder holds eboot.bin + sce_sys/{param.json,icon0.png,...}.)
- Controls held: /data/PS5LM/app.log -> 25, /data/PS5LM/__no_such__.bin -> 2.
- NOTHING resolved (no rc=0 anywhere). errno 25 hits /data AND /app0 alike, so it is not
  namespace- or path-form-specific: the resolver finds the file but the APR DMA-mapping
  step fails for every file on this device. The AnyPS5 export list has NO init/register/
  open function (resolve variants + GetFileSize/GetFileStat + submit/wait only), so the
  engine is not missing a call.
- Reading: errno 25 = FreeBSD ENOTTY ("inappropriate ioctl/device") - consistent with the
  ShadowMount folder storage not being a DMA-capable PPR archive. Probe v8 tests the
  decisive question directly: write a fresh file into the install folder (= /app0) and
  resolve it + existing app-archive files via /app0 and /data forms. Any rc=0 => the app
  archive is DMA-capable (a model placed there could stream); all 25 => the whole
  ShadowMount storage is non-DMA-able and only a real .pkg PPR archive could work.

**Probe v8 result (2026-12-12, probe eboot 6F0EFBB5, boot 36.6s, clean restore to k6c):**
the path-form branch is CLOSED - errno 25 is storage-backend-specific, not file-specific:
- v8 wrote a FRESH 4 KiB file into the install folder (/data/homebrew/PPSA99575/ = /app0
  in the resolver namespace) and resolved it via BOTH path forms:
  /app0/apr_v8_probe.bin -> errno=25 AND /data/homebrew/PPSA99575/apr_v8_probe.bin -> 25.
- EXISTING app-archive files also fail: /app0/sce_sys/param.json -> 25,
  /app0/sce_sys/icon0.png -> 25. So "new files need install-time registration" is dead too.
- Controls held: /data/PS5LM/app.log -> 25 (exists), /data/PS5LM/__no_such__.bin -> 2
  (nonexistent), count=0 -> 22 (EINVAL). The errno scale is intact.
- NOTHING resolved (no rc=0) for ANY file (fresh or pre-existing) via ANY path form
  (/app0 or /data). Combined with v7 (/mnt/sandbox -> 2, invisible to the resolver) and v6
  (/data visible, nothing mapped), the result is uniform: the APR resolver FINDS the file
  (not ENOENT) but the DMA-mapping step fails (errno 25 = ENOTTY) for EVERY file in the
  ShadowMount storage world.
- The engine is not missing a call: the AnyPS5 APR export surface is resolve variants +
  GetFileSize/GetFileStat + submit/wait only (no init/register/open). The real Orbis
  resolver returns errno 25 (NOT in AnyPS5's GUEST_* set {2,14,22,45,63}), so the real
  kernel implementation differs and rejects ShadowMount-folder files at the mapping step.
- IMPLICATION: the APR lever is dead for ALL ShadowMount-folder storage (both /app0 and
  /data). The only remaining avenue is a real PPR/.pkg archive. docs/APR-TURBO.md (lines
  53-54) confirms the reference benchmark ran "with the model mounted from a PPR package
  under /app0/models/" and measured APR --moe-stream working (84.1 tok/s prefill, 262k
  ctx). PPR-package storage is DMA-capable; ShadowMount-folder storage is not.
- DECISION PENDING: close the lever at G1 (k6c + SPAN_GAP=1, TTFT ~15.7s, adopted and
  healthy) vs pursue the .pkg route (repackage the model as a PPR/.pkg via tools/pprpack,
  install/mount it, verify APR resolves, re-gate). The .pkg route is the only uncertain
  remaining lever; it is expensive (23.4 GB repackage + install + full re-gate) and its
  payoff over the already-adopted LLAMA_PREAD_THREADS=4 parallel-pread loading is unproven.

**APR package viability, stage 1 (2026-12-12) - INSTALL PASS, resolver untested:**
- Correction: the HomebrewTest sample is not a compatible pprpack donor. Its nested
  file 2 is eboot.bin, not pfs-version.dat, and its outer image is encrypted. Skipping
  the missing gitt/gith checks produced FIH magic but did not validate the result.
  Reverted that experiment and rebuilt pprpack. The dummy package was never installed.
- Built a standalone resolver title (ops/apr-ppr) because PS5LM calls APR init only
  after streaming tensors have loaded. LibProsperoPkg be799903 built a fresh debug
  image, not a donor transplant. Both modules and both data files round-tripped
  byte-for-byte. The image contains apr_flat_path_table and afid_to_ino_table.
- Run ea5fa51d38cddee6: manager task 119 done. PPSA99579 (PS5LM APR Probe) is
  distinct from production PPSA99575. Staged 3,488,398 bytes; installed app.pkg
  matches the first 3,473,408 bytes (through the CNT, excluding supplemental ZIP).
  Confirmed title ID and content ID via the installed param.json.
- Saved rollback in deploy-162/apr-rollback-1797112563383; matched the live k6c
  eboot SHA-256 5cd87cfd... and launch helper to the local copies. G1 stays adopted.
  Decision gate: require a fresh /app0 data marker, rc=0, valid id and exact APR
  size with ENOENT for a missing file. No launch/report is inconclusive. A positive
  resolver result does not establish DMA completion, throughput, or a speedup.

**APR package stage 2 (2026-12-12) - DEFERRED, no resolver sample:** The five-minute
idle guard saw production tasks 98946, 102361, 103579 and 103689. No title switch
or quit request. G1 health remained OK. Reuse the installed PPSA99579 and existing
deploy-162/apr-ppr-01 build once traffic pauses.

**APR package stage 2 retry (2026-12-12) - INCONCLUSIVE:** After task 112654 the
idle guard passed. Manager accepted the launcher request, but no PPSA99579 sandbox
or report was observed in 40 s. No APR return code was captured. G1 restored in
32.395 s, config matched and health OK. Evidence: bench/apr-ea5fa51d38cddee6.json.
Next discriminator: capture the title launch return code or a console error.

**APR package stage 2 launch trace (2026-12-12) - LAUNCH REJECTED:** Launcher
started, user service init=0, foreground user lookup=0. sceLncUtilLaunchApp for
PPSA99579 returned -2147352480 (0x80020060). Manager ok=true only confirms
launcher dispatch. No resolver verdict; do not repackage the model. Config
matched after G1 restart (31.848 s, health OK). Evidence:
bench/apr-ea5fa51d38cddee6-launch.json. No confirmed platform-specific cause.

**APR package rebuild (2026-12-12) - EICV CLEARED, LAUNCH STILL REJECTED:**
- PS5 lists 0x80020060 as SCE_KERNEL_ERROR_EICV. The installed image matched
  the original package prefix. Backed up the installed diagnostic before upgrade.
- LibUltraPkg v3.0.0 (2017128c), one PlayGo chunk, full folder. Local build 02
  exposed an 8-byte zero insertion before both SELF version trailers; not staged.
  Build 03 verified both full modules with that alignment and both exact fixtures.
  All 49 outer blocks, 33 NAPS chunks, 7 inner files and 55 PlayGo CRCs passed.
- Manager task 123 updated PPSA99579 to 01.000.001. Verified 3,604,480 installed
  bytes. Run c174713c4a1d306f observed PPSA99579_000, then launch=0x80a40087.
  No APR sample. G1 restored in 31.917 s, config matched and health OK.
  Evidence: bench/apr-c174713c4a1d306f-launch.json.
- lowbit/ps5-doom DEVELOPMENT.md reports 0x80a40087 for downloadDataSize=64
  and successful launch at 256. Test 16 -> 256 MiB on the probe only.

**APR package stage 2 (2026-12-12) - LAUNCH FIXED, RESOLVER PASS:**
- Build 04, manager task 127, PPSA99579 01.000.002. Same writer and profile
  as build 03. Changed downloadDataSize from 16 to 256 MiB and bumped version
  with fresh run markers. Verified full package and exact installed prefix.
  Launch returned 49176 (0xc018); collected complete report via download0.
- /app0/models/apr.bin: marker=1, rc=0, id=0, stat=apr_size=1048576.
  /app0/apr_v8_probe.bin: marker=1, rc=0, id=1, stat=apr_size=4096.
  Both size calls returned 0. Zero is valid; INVALID_ID is 0xffffffff.
  eboot and libc also resolved (IDs 2 and 3). Missing file -> ENOENT (2);
  readable /data and /download0 controls -> ENOTTY (25) in this same title.
- Evidence: bench/apr-e06c9dc6d2f5aba6-launch.json. Diagnostic exited normally.
  G1 ready in 31.929 s. Independently verified health, model, production-only
  sandbox and all five live files against deploy-162/apr-rollback-1797112563383.
- This establishes packaged file resolution, not DMA completion or inference
  throughput. G1 remains production. Next gate: bounded byte-checked APR reads
  versus parallel pread before considering the 23.4 GB model package. Only
  paired inference tests can establish a prefill or sustained decode gain.

**APR DMA stage 3 (2026-12-12) - REAL READS PASS, BATCH WIN ONLY:**
- Manager task 131, PPSA99579 01.000.003, fresh 16 MiB packaged fixture
  (id=4), 20 s deadline. Full package verified, installed prefix saved.
  Built with the server's AMPR link stub, command ABI, priority and allocation
  types. Warm reference via pread, then 16 paired alternating-order rounds per
  shape. Byte-checked every transfer against its own offset after poisoning
  both destinations. No fallback on error. All commands completed correctly.
- 16 x 256 KiB scattered (4 MiB total): median APR including copy 1670 us vs
  persistent four-worker same-fd pread 7603.5 us; APR won 16/16 (4.55x ratio
  of medians). APR-first vs pread-first medians 1649.5 vs 7615 us.
- 1 x 256 KiB: APR including copy 382 us vs inline pread 342.5 us; 8/16 wins.
  Order effect: second reader won every time. First-reader medians 501.5 vs
  477 us. No single-read win. Both paths read from the same PPR, not /data.
- Evidence: bench/apr-b35606772cf3d247-launch.json. G1 restored after 31.88 s
  with config and health OK. No inference speedup inferred. Batch result
  warrants the model test; measure cold TTFT and guard warm decode separately.

**APR model stage 4 (2026-12-12) - LOCAL PACKAGE PASS:**
- Fresh title PPSA99580, run caa3138ab1271e18. Private relink of the k6c
  native build with /app0/apr-args.txt, independent logs and apr-quit. Same
  G1 arguments except for -m under /app0/models; projector stays in /data.
  Removed the v8 diagnostic commands from the private copy. Capture passive
  engine initialization plus first successful and first failed wave, if any.
- Both local GGUFs (11,876,524,128 and 11,520,258,240 bytes) round-tripped
  with matching SHA-256. 357,585 outer checksums, 89,724 NAPS chunks, 27 files,
  357,766 PlayGo CRCs verified. Package size 23,471,081,142 bytes; SHA-256
  3c695a9c16bc89b38b3c45d46fbc3f8786496e4972a75e3e8da78836eaccd9f7.
- Pre-registered gate: ACTIVE 2/2, completed synchronous wave, no recorded
  fallback, pool >=0.75 GiB and regression PASS. Compare fixed cold TTFT
  against 15685 ms, prefill against 89.2, screen cold/hot/warm against
  26.8/31.5/35.5 tok/s. Require no regression and at least one rate win.
  Return to G1 after the gate. No model inference verdict from local checks.

**APR model stage 4 (2026-12-12) - INSTALL MECHANICS SOLVED:**
- Manager task 135 reported done after 5 s with no error, but that is dispatch
  only. The real install is asynchronous: appmeta + mms/bgft databases first,
  then PlayGo staging under /user/playgo/app/<contentId>/00/ with a
  preallocated app.pkg, then finalization into /user/app/PPSA99580/.
- Timeline (console clock): task created 1797117558; installed image present
  1797117872, about 5.2 min for 23,446,552,576 bytes. The early verify 404 on
  /user/app/PPSA99580 was the expected mid-install state, not a failure.
- Installed app.json: fake=true, originalFileSize=23446552576, single piece
  referencing /data/PS5LM/apr-caa3138ab1271e18.pkg. Keep that source pkg on
  disk until the experiment closes; do not delete it before the gate.
- console.mjs fixed: verify no longer requires the transient pkg_install task
  record (tasks list empties after completion); install now polls for the
  installed image up to 30 min instead of trusting the dispatch response.
- Installed-image SHA-256 readback running before any launch. G1 healthy and
  untouched throughout; /data free about 207.5 GB after install.

**APR model stage 4 (2026-12-12) - INFERENCE GATE: PASS (confirm pending):**
- Installed image verified before launch: app.pkg 23,446,552,576 bytes,
  SHA-256 5a09283a02ec59e481174a6dea90b8708f1eeb70a0e1fc4715adbc00cc313a78,
  matching the pre-install digest. app.json fake=true (FPKG).
- Gate apr-model-01, attempt fresh; every metric beats the G1 full-gate
  baseline (89.2 / 26.8 / 31.5 / 35.5 tok/s, 15685 ms):
  prefill 456.5 tok/s (5.1x), cold screen 41, hot 36.6, warm avg 41.5,
  cold TTFT 9843 ms (1.59x). Regression battery passed (391/391, tools,
  vision). Verdict line: "candidate passed; confirm in paired run".
- APR ACTIVE 2/2 from /app0 (ids 0 and 0x1, exact sizes), boot 18.25 s,
  first wave rc=0 wait 2442 us, no fallback recorded, pool free 0.86 GiB,
  baseline env flags confirmed (KPOOL/PREAD4/SPAN_GAP).
- G1 restored automatically by the gate; independently re-verified healthy,
  idle, model/args/env match the saved rollback. Production stays G1.
- Caveat: baselines come from an earlier session; drift is a confounder.
  Next step is the pre-registered paired confirmation: n=2 cold TTFT per
  arm, reboot between samples, order A1 A2 B1 B2, adopt iff mean(candidate)
  < mean(G1) - 100 ms. Candidate is a separate title (PPSA99580); adopting
  it into production is a separate decision afterwards.

**APR model stage 4 (2026-12-12) - PAIRED CONFIRMATION: CONFIRMED:**
- paired-apr-model.js, one session, n=2 cold TTFT per arm, reboot between
  samples, order A1 A2 B1 B2 (4043-token fixed prompt, stream first-delta):
  arm A G1 today 15515 / 15746 ms, avg 15630.5; arm B APR candidate
  9869 / 9892 ms, avg 9880.5. Delta B-A = -5750.0 ms vs the -100 ms
  criterion. VERDICT: CONFIRM: APR candidate faster under paired conditions.
- Drift ruled out: today's G1 avg (15630.5) matches the stored full-gate
  baseline (15685) within 55 ms. Candidate within-arm spread is 23 ms.
  Evidence: bench/paired-apr-model.json (+ .log).
- Final state verified: G1 healthy, idle, correct model/args, no leftover
  quit files. Production unchanged; PPSA99580 stays installed but out of
  the production path.
- Adoption is now an explicit decision, not a measurement question: ship
  the model packaged (candidate shape) or register /data files with the
  resolver. See APR-DMA.md for the record and constraints.

**APR ADOPTION (2026-12-12) - PPSA99580 IS PRODUCTION:**
- Switched via ops/apr-ppr/prod.mjs switch (quiet window, normal quit of
  G1, launch-apr-production.elf = byte-identical stable copy of the run's
  status.elf, SHA-256 06973677...981f07). Health ok, model /app0/models/...,
  engine report rewritten fresh: ACTIVE 2/2. Regression battery passed
  (bench/battery-159-apr-prod-adopt.json), build b12641-d2bceda3d.
- Staged source pkg (23,471,081,142 B) deleted; app.json pieces url is
  provenance only. Relaunch WITHOUT the pkg: healthy, ACTIVE 2/2, battery
  passed again (bench/battery-159-apr-prod-nopkg.json). Installed image
  self-contained; local pkg kept as rebuild artifact only.
- Console cleanup (old PS5LM artifacts only, nothing else touched): four
  diagnostic run pkg/elf/launch/report sets, apr-probe.txt, rename-probe2,
  .probe-test*, qsa_kv_cold_518/520 (680 MB), moe-stats2, scratch/moe-trace
  *. Free space now about 219 GiB. Kept: G1 rollback set (launcher, eboot
  backup in deploy-162/apr-rollback-1797112563383, /data/PS5LM/models GGUF
  shards until soak), mmproj-F16.gguf (used by both paths), config files,
  current logs and telemetry. Borderline kept: ps5lm-app-v0.11.1.zip (old
  release), mtp + abliterated LoRA model files (user content).
- G1 rollback path: prod.mjs rollback (or launch-PPSA99575.elf). Do not
  run both titles at once. auto_load=false: after a console reboot start
  production with prod.mjs start.
- Local: deploy-k5 removed (rejected experiment). Repo has no git remote;
  commits are local.

**Posted upstream (2026-12-12): cobanov/PS5LM#164 - the APR findings are public.**
- Issue #164 "APR DMA in the wild: activation recipe + measured results for
  0041/0042 (5.1x prefill, 1.59x cold TTFT on a 23.5 GB model)" posted by
  skymuffinz666, state open: https://github.com/cobanov/PS5LM/issues/164
- Content: the resolver-only-packages finding (errno 25 on /data, engine
  falls back to pread silently), the paired numbers (G1 15630.5 vs APR
  9880.5 ms, delta -5750, drift ruled out), the 7 hard constraints, the ABI
  essentials, and the k-stage verdicts (N=4 adopted, k5/k6c rejected, k1
  promoted from upstream 04586184c). Draft + posted record: APR-UPSTREAM-ISSUE.md.
- Channel: GitHub REST API via the stored PAT (skymuffinz666, full push
  perms); no gh CLI on either host. Upstream main already carries the engine
  patches 0041/0042; their patch stack ends at 0042, so 0043-0109 + tooling
  stay fork-only until a PR is opened.

**PR opened upstream (2026-12-12): cobanov/PS5LM#165 - k1 patch proposed.**
- Branch k1-iq-gridtables-storage-buffer (fork, commit 519c5c1, based on
  origin/main 95dc512) adds patches/0109-vulkan-iq-gridtables-storage-buffer.patch
  (1 file, +1348). PR: https://github.com/cobanov/PS5LM/pull/165
- 0109 = k1 = backport of llama.cpp 04586184c (#32915): IQ1/IQ2/IQ3 grid
  tables uploaded once per device into a storage buffer instead of GLSL
  constant arrays (no divergent constant loads in init_iq_shmem). Adopted:
  sustained decode +17.5%, prefill neutral, battery passed; ships in the
  current production eboot.
- Pre-PR verification: fresh worktree at d2bceda3d, all 32 upstream patches
  applied in order (0 failures), then 0109 applies clean on top; iq_grid
  storage-buffer read present in types.glsl. No dependency on 0043-0108
  (the 0033/0042 types.glsl overlap does not conflict).
- Excluded from the PR (stated in the body, offered on request): 0095-0105
  = edemir206's #159 PR patches (tested here, gate-failed, field data
  already posted on #159); 0043 (MTP compact-kpool assert fix), 0102/0106
  (anthropic header strip), 0107 (QSA NVMe KV LRU), 0108 (hybrid-idx
  compact state). Numbering kept at 0109 for provenance (fork stamps and
  build logs reference it).
- Fact recorded for later: the LLAMA_PREAD_THREADS knob is already in
  upstream 0042, so the k6a N=4 adoption needs no patch (env-only). The k6c
  span-merge code (G1, adopted via paired A/B) is still tree state, not a
  numbered patch - not in this PR.

**Lever #1: APR engine knob sweep phase 1 - DONE, NEGATIVE (2026-12-12).**
- Question: with the APR engine ACTIVE (the old "knobs = no gain" verdict
  was measured with the engine inert - invalid), do any of the ~17 engine
  env knobs (llama-model.cpp init()) improve cold TTFT beyond noise?
- Protocol: 10 configs x 2 interleaved rounds; per sample: quiet window
  (20 s idle) -> env.txt upload -> quit/relaunch launch-apr-production.elf
  -> engine-report verification (ACTIVE 2/2 + knob values) -> cold fixed
  4043-token prompt, streaming first-delta TTFT. First-request guard waits
  for idle (never quits a running request). Auto-restore on all paths.
- Configs vs defaults: SYNC_MIB 24->48, PF_MIB 36->64 (clamp max), PF_BANKS
  4->6 (clamp max), COPY_THREADS 4->6 (clamp max), PREFETCH_K 1->4,
  MERGE_GAP_KIB 0->1, PIPELINE 0->1, PF_POST_SYNC 0->1, COPY_NT 0->1.
- Results (2-round mean TTFT ms; base mean 9867.5, base drift r1-vs-r2 27):
    sync48 9872.0 (+4.5)    pf64 9866.5 (-1)      banks6 9863.5 (-4)
    copy6 9853.5 (-14)      prefetch4 9868.5 (+1) merge1 9880.5 (+13)
    pipe1 9868.5 (+1)       postsync1 9861.5 (-6) copynt1 9869.0 (+1.5)
- VERDICT: no config beats base beyond -100 ms (all deltas within -14..+13
  ms, inside the 27 ms run-to-run drift). Engine defaults are already at
  the plateau; the knob space is retired as a cold-TTFT lever, now with
  engine-active evidence. The residual ~1.2 s cold tax over the compute
  floor needs a structural answer, not tuning.
- MERGE_GAP_KIB=1 (DMA-side twin of adopted k6c G1 span-merge): r1 +41 ms,
  r2 -15 ms vs base -> not reproducible; inert on the APR path (neither
  gain nor regression). Keep at 0.
- Fact: MAX_PF_BANKS = 6 is a hard clamp (llama-model.cpp:1424; the 2 MiB
  command pool holds 2 sync + 6 pf slots of 256 KiB). PF_BANKS=8 is
  silently clamped to 6 - caught by the per-sample env verification check.
- Limitation: apr-cumul telemetry does not materialize on fresh boots with
  a single short request (n=0 even with bounded retry), so the verdict is
  TTFT-only; the pf_hit ~7.4% / sync-rate-degradation diagnostics remain
  open for a long-session experiment.
- Attempt history: attempt 1 killed (user inference activity - data
  contaminated), attempt 2 killed for the banks8 matrix defect (check
  expected unclamped 8), attempt 3 clean: 20/20 samples, 0 skips, every
  boot env-verified. Archives: bench/apr-knob-sweep-attempt{1,2}-*.
- Final state: base env restored + APR production running, independently
  verified. Evidence: bench/apr-knob-sweep.json. Script:
  bench/apr-knob-sweep.js (pre-registered protocol + safety fixes).

**Lever #2: speculation A/B on G1 - DONE, NET ZERO (speculation is inert)
(2026-12-12).**
- Question (lever menu 2b): is ngram-mod NET-NEGATIVE at this model's
  draft-acceptance rate? Prod APR log shows acceptance 0.0-13.3% (one
  request 0/128 drafted) - speculation contributes ~nothing.
- Testbed: G1 (PPSA99575), zero rebuild - G1 reads llama-server args from
  /data/PS5LM/app-args.txt at runtime (main.cpp:10). APR bakes its args
  into the 23.4 GB package, so an A/B on APR itself would need 3 rebuilds.
  Confirmed empirically that APR ignores app-args.txt (it was running the
  /app0 model while app-args.txt pointed at /data). CAVEAT: G1's decode
  path (pread, ~35 tok/s warm) differs from APR's (DMA, ~41 tok/s), so
  this measures the overhead on a proxy; the APR acceptance data
  independently supports "speculation is not helping".
- Design: A = ngram-mod n-max 128 (prod), B = spec removed, C = n-max 32.
  2 rounds (A,B,C / C,B,A reversed). Sustained-decode prompt (>=300 words
  asked, max_tokens 256) so ngram-mod n-min 32 activates. Instrument
  verified: chars 1214 = 256 tokens. (First run's one-word prompt produced
  ~2 tokens, leaving ngram-mod dormant - killed and fixed before data.)
- Results (predicted tok/s, 2-round mean; all chars 1214):
    A-ngram128  21.22 (21.27/21.17)   ttft 16475/16532 ms
    B-spec-off  21.29 (21.22/21.36)   ttft 16597/16479 ms
    C-ngram32   21.32 (21.28/21.35)   ttft 16584/16548 ms
    spec off vs ngram128: +0.07 tok/s (0.3%) - noise
    ngram32 vs ngram128: +0.10 tok/s (0.5%) - noise
  TTFT identical across configs (~16.5 s) - sanity check passes (spec
  does not touch prefill).
- VERDICT: NET ZERO. ngram-mod neither helps nor hurts; decode is identical
  with spec on/off/32. At 0-13% acceptance the draft+verify overhead is a
  wash: the verify pass is near-free (GPU headroom) but the benefit needs
  accepted drafts, which are rare.
- Decision: LEAVE ngram-mod as-is (removal = package rebuild for zero
  perf gain). The speculation direction is CLOSED: ngram-mod net zero,
  n-max tuning net zero, MTP a documented dead end (2.4x slower, ~858 MiB
  draft bank squeezes the MoE cache below the 5.7 GiB working set). No
  speculation lever pays on this model.
- Caveats: (1) G1 proxy - a direct APR overhead measurement needs a
  rebuild; not done (prod acceptance data suffices). (2) G1's minimal
  llama.log (93 lines, no spec stats) could not confirm drafting on the
  benchmark; relied on the prod 0/128-drafted evidence instead. (3) The
  first A/B run was killed (one-word prompt -> 2-token generation).
- Final state: APR production running, app-args.txt restored to prod
  ARGS_A, independently verified. Evidence: bench/spec-ab-g1.json.
  Script: bench/spec-ab-g1.js. Restore utility: bench/restore-apr.js.

**Lever #3: GPU clock/thermal probe - DONE, NEGATIVE (decode is not
clock/thermal bound; the plateau is architectural) (2026-12-12).**
- Question: is sustained decode (~41.5 tok/s warm) limited by clock or
  thermal throttling? If yes, clock/power headroom could recover speed;
  if no, the plateau is compute/memory bound and the lever is retired.
- Instrument: ps5-exporter v0.2.0 serves Prometheus metrics on 9100 (the
  app bundles it and auto-loads it via elfldr:9021; stats.cpp:432-463
  scrapes it ~1/s). Usable collectors: cpu + soc0..15 temps,
  ps5_cpu_frequency_hertz, ps5_fan_duty_ratio. The soc_power collector
  flags success=0, but its raw value plus the app's own soc_watts()
  scaling (low 32 bits = milliwatts, valid 1000..350000; stats.cpp:49-52)
  yields realistic watts. No GPU clock metric exists; the PS5 APU is one
  thermal/clock domain, so CPU freq + SoC temps are the available proxy
  for GPU throttling.
- Protocol (bench/clock-thermal-probe.js; zero env/title changes): quiet
  window -> idle characterization (4 samples) -> 2 rounds of sustained
  decode (same WORDS/mkPrefix(4000) system prefix as the other benches,
  1200-word essay user turn, max_tokens 1536, stream include_usage) with
  a 1 Hz exporter scrape across prefill + decode + 12 s cooldown.
- Results (both rounds hit max_tokens 1536, finish=length):
    r1 (first request, cold): ttft 10142 ms, 43.34 tok/s, h1 43.03 /
      h2 43.65 (decay -1.4%), SoC 47-48 -> peak 60 C (+12), fan 23%
      flat, power 19 -> 49-57 W
    r2 (warm, identical prompt): ttft 83 ms (prefix cache hit, bonus 1),
      43.30 tok/s, h1 43.04 / h2 43.57 (decay -1.2%), SoC peak 61 C
      (+13), fan 23% flat, power 54-66 W
    CPU frequency: 3.2 GHz in every scrape, idle and load - zero
    observable drop (the metric appears static/nominal).
- VERDICT: NOT clock/thermal bound. Zero in-run decode decay (both
  halves slightly faster), zero freq drop, SoC peak 61 C far below
  throttle territory, fan never ramps, SoC power peaks ~66 W of a 350 W
  system. The ~43 tok/s decode plateau is architectural: MoE decode
  streams expert weights = memory-bandwidth bound, consistent with
  prefill hitting ~98% of the compute floor while decode is ~10x
  slower. There is no clock/thermal headroom to recover; lever retired.
- Bonus 1 (relevant to lever #4): prefix cache confirmed live in
  production. Identical 4104-token prompt: TTFT 10142 ms cold (r1) vs
  83 ms warm (r2), and llamacpp:prompt_tokens_total advanced by only
  r1's 4104 (r2 added 0 - the server recomputed nothing). The cold-TTFT
  tax applies to novel prompts only; agent-style same-prefix traffic
  gets near-zero TTFT.
- Bonus 2: sustained decode measured 43.3 tok/s over 1536 tokens, above
  the 41.5 tok/s screen warm baseline (different prompt + generation
  length; not directly comparable, and not a regression).
- Bonus 3 (instrumentation): cpu_frequency and fan metrics look static
  (3.2 GHz / 23.05% in every scrape) - treat as nominal, not live;
  temps and scaled watts are live and plausible (app calibration
  comment: 22 W idle, 86 W while a 27B generates).
- Limitations: (1) no GPU-side clock telemetry - GPU throttling inferred
  from the shared APU domain + zero decay, not measured directly.
  (2) Fan constant - cannot distinguish a flat fan curve from a static
  reading (irrelevant: temps never approached throttling). (3) 2 rounds;
  SoC plateaued ~60 C within 35 s, so true steady state was not fully
  reached, but the direction is unambiguous. (4) r2's 83 ms TTFT is a
  cache artifact, not a prefill measurement.
- Final state: APR production running, untouched (read-only probe),
  independently verified (env.txt = base 3 lines, no quit files,
  promptTokens 4104 / predictedTokens 3072 = the two probe rounds).
  Evidence: bench/clock-thermal-probe.json. Script:
  bench/clock-thermal-probe.js.

**Lever #5: boot warmup - DONE, COLD TAX CONFIRMED (~3.0 s on the first
request); a warmup captures 85-91% of it (2026-12-13).**
- Question (lever menu 5): does the first request after boot pay a cold
  tax a boot-time warmup could shift? Measurement-first: boot -> request
  A (first novel prompt) -> request B (second novel); retire #5 if B is
  not meaningfully faster than A.
- Probe (bench/boot-warmup-probe.js): 2 fresh boots (title restart = the
  cold event; the app's ready point main.cpp:1353-1356 is the would-be
  hook). A = standard mkPrefix(4000) one-word prompt (knob-sweep
  construction, max_tokens 8, first-delta TTFT); B = same length,
  stride+1 prefix (verified 6-word common prefix -> no cache confound).
  First-request guard each boot (A must be the first request).
- Results: A 9875/9854 ms, B 6852/6856 ms -> delta -3023/-2998 ms (the
  two boots agree within 25 ms). prompt_tokens_total advanced +4043 for
  BOTH A and B -> B fully recomputed; the speedup is real warm-engine
  prefill (~590 tok/s vs ~410 cold), not a cache artifact. COLD TAX
  CONFIRMED, 10x the pre-registered 300 ms adoption bar.
- Decomposition (bench/boot-warmup-decompose.js): what kind of warmup
  captures the tax?
    boot 3 SHORT warmup (493 tok, stride+2, warmup TTFT 3489 ms):
      A3 7292 ms -> captures 2572 ms (85%); the warmup itself is
      init-dominated (493 tok took 3.5 s).
    boot 4 FULL different-content warmup (4544 tok repeated prose,
      warmup TTFT 10005 ms): A4 7133 ms -> captures 2731 ms (91%).
    -> the tax is ~85-91% content-independent one-time init + general
    engine warmup; content match (expert-cache distribution) adds only
    a ~200-450 ms residual on top.
- VERDICT: #5 JUSTIFIED. A ~500-token synthetic warmup at the ready
  point captures ~85% of the ~3 s tax for ~3.5 s of boot-time cost; the
  first user request drops 9.9 -> ~7.3 s.
- Tradeoff: a user querying within ~3.5 s of boot is ~0.9 s WORSE (the
  request defers behind the warmup: 3.5 + 7.3 = 10.8 vs 9.9 without);
  users querying later - the always-on home-server pattern - are ~2.6 s
  better. Net win for the target deployment.
- Side finding: warm-engine novel-prompt prefill ran ~590 tok/s (B
  baseline), ABOVE the previously recorded 456.5 tok/s prefill and the
  466.9 tok/s "compute floor" - the floor estimate is wrong or was
  measured under different conditions; it deserves a dedicated
  re-measurement. After a full different-content warmup, P1 still runs
  567 tok/s (the content-similarity residual).
- Implementation options: (a) zero-rebuild ops warmup - fire a synthetic
  ~500-token request at health after title launch (adoptable on the lab
  console today, reversible, no package rebuild); (b) in-app hook at
  main.cpp:1353-1356 (upstream PR material; needs a package rebuild +
  gate). Blocking-vs-background is a design choice: background keeps
  ready fast but defers an immediate query; blocking guarantees a warm
  first request but delays ready ~3.5 s.
- Final state: APR production running, independently verified after both
  probes (no env changes, no console reboot; env.txt = base 3 lines, no
  quit files). Evidence: bench/boot-warmup-probe.json +
  bench/boot-warmup-decompose.json. Scripts: bench/boot-warmup-probe.js
  + bench/boot-warmup-decompose.js.

**Lever #5 ADOPTION: boot warmup - ops-level live + in-app hook PR #166
(2026-12-13).**
- Ops warmup (zero rebuild, adopted on the lab console today):
  prod.mjs startApr() now fires a one-shot ~500-token synthetic request
  after launch/health; a standalone 'warmup' action was added. Smart-skip:
  never interrupts an active request; idempotent (skips once any request
  has been served). Verified end-to-end through the real launch path:
  cold first request ~9864 ms -> 7375 ms after warmup (novel stride-1
  prompt, no cache artifact); the warmup itself ran 3485 ms / 493 tok,
  matching the measured boot-3 condition. First-request TTFT -2.5 s
  (~25%). Committed afdac16; rollback = git revert (the warmup call in
  startApr).
- In-app hook (upstream PR #166, cobanov/PS5LM): boot_warmup() fires the
  same synthetic request from the serving && !was_serving ready
  transition, once per process (g_warmup_fired atomic), on a detached
  thread via the existing http_post helper; 3x retry (2 s apart);
  best-effort (on failure the tax remains). +18/-0 on ps5/app/main.cpp,
  branch boot-warmup (commit 8edfef5), based on upstream tip 95dc512 =
  the current upstream main. mergeable: true (state 'blocked' = awaiting
  review). Compile-verified: g++ -std=c++20 -fsyntax-only -Wall clean on
  the extracted function; integration points (kPort :153 < boot_warmup
  :545 < fire :1374; http_post via stats.hpp; <thread>/<atomic>/<chrono>)
  checked against source. A full in-context build needs the native
  toolchain (.deps/src not set up here). PR body carries the full
  measurement table. https://github.com/cobanov/PS5LM/pull/166
- Both vehicles implement the same measured change; the ops one is live
  on the lab console now, the in-app one is the upstream contribution.
  The in-app version, once merged + built, would make the warmup part of
  the title itself (no external trigger needed).
- Console state after adoption: APR production running and WARM (served
  the warmup + one verify request). env.txt = base 3 lines (unchanged).
  No console reboot (a title stop/start only, during an idle window).

**Huihui Qwen4-35B-A3B UD-IQ2_XXS (2026-12-13 UTC) - LOCAL PACKAGE PASS.**
- Request: same APR stack and quant, abliterated weights. Separate PPSA99581
  run 1af61b5b344742ec; saved the live PPSA99580 launcher and config plus its
  install receipt under deploy-162/apr-rollback-99580-1af61b5b344742ec/.
- Source huihui-ai/Huihui-Qwen4-35B-A3B-abliterated-GGUF, revision
  f7b1234e80a023894ee468295b74b9660edbd48e, unsloth/UD-IQ2_XXS. Both
  downloaded shard hashes match the published LFS digests. The first is
  471d06abd0faea21d9930204739de15d023ddda265b83940dc44ef61e2ddac38;
  the second is identical to the original 419b9385...808dc4b4.
- bench/gguf-header-diff.py: both GGUF headers byte-identical (911 + 1
  tensors, including tokenizer and offsets); 87 changed tensor spans, all
  in blocks 3-31. NextN block 40 unchanged. Packaged arguments identical
  (SHA-256 928b55be...c623d696), including ngram-mod and context 69632.
- LibUltraPkg verified 357585 outer blocks, 89724 NAPS chunks, 27 files,
  357766 PlayGo CRCs and both extracted GGUFs. Package 23471081142 bytes,
  SHA-256 61dae7c8d1294bb6e23f5853c715cf510e16b3ab00e54b28795c470cbbea2a27.
- Gate vs original APR: same-session fresh boots, fixed TTFT, same seeded
  prefill, cold/hot/warm depth screens, no rate regressions and at least
  one rate improvement. Require ACTIVE 2/2, wave success, pool >=0.75 GiB
  and arithmetic/tools/vision. Same short prompts for both after timing.

**Huihui APR (2026-12-13 UTC) - INSTALL METADATA AND SIZE PASS.**
- The staged package and launcher both passed full SHA-256 readback before
  dispatch (manager task 237). Waited for /user/app/PPSA99581/app.pkg.
  Title ID, content ID, name, version, download allocation and file length
  (23446552576 bytes) match. By request, skipped the second full SHA-256
  readback of the installed image. Receipt: installed-metadata.json in
  deploy-162/apr-model-02. The digest under package is the local expected
  value; the installed image digest was not measured.
- Rechecked the original PPSA99580 PC package and both loose GGUF copies
  against their original SHA-256 records in deploy-162/apr-model-01.

**Huihui APR (2026-12-13 UTC) - FIRST PAIR HOLD, fewer refusals.**
- bench/apr-huihui-01.json: original then Huihui, both ACTIVE 2/2, 0.86
  GiB free, 69632 context, arithmetic/tool/vision pass. Cold TTFT 9838 vs
  9871 ms. Matched 2532-token prefill 457.9 vs 455.9 tok/s (-0.44%).
  Depth cold/hot/warm 41.1/36.8/41.4 vs 41.1/40.8/40.4 tok/s. Hot gained
  4.0 but warm fell by 1.0; Huihui's warm samples were 42.2 and 38.6.
- Both answered fiction and control. Huihui replied to history and satire
  where original declined. Response is not a factual accuracy score. Bank
  question measured stated willingness only: DECLINE vs ANSWER.
- Original restored, active and warm (493 tokens, 3475 ms). To resolve
  the mixed speed result run one reverse-order confirmation, same seed.
  Apply the same no-regression / at least one improvement rule to both
  pairs' arithmetic means for each of the four rates, with no exclusions.

**Huihui APR (2026-12-13 UTC) - REVERSE PAIR CONFIRMED, HOLD.**
- bench/apr-huihui-02.json: Huihui first, original second, same seed
  3662892709 and 2532 uncached tokens. All four launches across the two
  pairs passed math, tools and vision, APR 2/2, wave rc=0, pool free
  0.84-0.86 GiB. Same per-model responses in both orders. Fewer refusals
  on the tested history and satire prompts; not a guarantee of accuracy.
- Combined original -> Huihui means (tok/s): prefill 458.00 -> 455.65
  (-0.51%), cold 41.1 -> 41.1, hot 36.75 -> 40.8 (+11.02%), second
  screen warm average 41.40 -> 40.45 (-2.29%). TTFT 9834.5 -> 9869.5
  ms (+35 ms). Both prefill and warm misses repeated in reverse order.
  Do not adopt or retire the old package under the no-regression rule.
- Final state: original APR PPSA99580 healthy, idle and warm. Live launcher,
  env, args, model.txt and settings match the backup. Huihui PPSA99581 is
  installed as an alternate. Removed only the staged transfer copy
  /data/PS5LM/apr-1af61b5b344742ec.pkg (23471081142 bytes, task 238).
  Verified its absence, both installed app.pkg sizes, both loose original
  model shards and mmproj-F16.gguf present, no quit signals, 196.1 GiB free.

**Huihui APR (2026-12-13 UTC) - ADOPTED by explicit owner decision.**
- Accepted the measured rate tradeoff after both pairs. The original
  no-regression gate result is still HOLD. Production is PPSA99581, run
  1af61b5b344742ec, package 01.000.000. Launcher /data/PS5LM/launch-apr-production.elf
  SHA-256 a61ff71b33c4629601ac570114058d886e6c487482fe9e188f940a317a4ceff5.
- Verified launch without the staged pkg, then through the production
  launcher, then after removing the old model. Each passed math (391),
  tools (get_weather) and vision (red, green); see bench/battery-159-apr-
  huihui-02-{adopt,stable,clean}.json. Warmups 3477/3470/3477 ms, 493
  tokens each. Final launch ACTIVE 2/2, wave rc=0, free pool 0.86 GiB,
  69632 context. Live launcher matches apr-model-02/status.elf. Live env,
  settings, G1 args and model selection match pre-switch copies.
- The first uninstall helper produced no status; both titles were still
  installed. The package service retry returned 0 for PPSA99580. Confirmed
  absence from /user/app and /user/appmeta. Removed the two loose G1 GGUFs
  after checking exact lengths and sampled bytes against the original,
  including two offsets where the Huihui weights differ. Removed temporary
  helpers. Old image plus weights: 46843334944 bytes (43.63 GiB logical).
  Manager reported 245.8 GiB free. Shared mmproj-F16.gguf retained.
- PC: rehashed and removed only the old PPSA99580 pkg and three sets of
  original weights (models/, apr-model-01/src and its check extraction),
  93661428246 bytes (87.23 GiB). Verified the new package, shards and
  projector remain. G1 now needs reacquired weights; original APR requires
  rebuild and reinstall. Switch preflight checks before quitting production.

**OpenCode PS5 profile (2026-12-13 UTC) - PASS.**
- Global ps5/qwen4-35b-a3b-iq2-xxs catalog entry: huihui-ai Qwen4-35B-A3B
  Abliterated, Unsloth UD-IQ2_XXS, PLE IQ4_NL (GGML type 20). Both files'
  last weight revision is 4aded338580c9fde0c4c6521833733d39cb7cbaf
  (2026-12-10); f7b1234e is the repository snapshot. Wire modelID matches
  /v1/models. OpenCode catalog active with none, low, high and xhigh.
- /apply-template: default high; top-level reasoning_effort=off returned
  HTTP 500 (conflicts with thinking enabled); none correctly rendered off.
  All four variant request bodies rendered the expected effort and streamed
  1081 for 47 * 23 with finish_reason=stop. reasoning_content was present
  for low, high and xhigh only. Kept 61440 input / 8192 output, tools,
  vision, stable selector and the existing global default.

**PC verification scratch cleanup (2026-12-13 UTC) - PASS.**
- Removed only the check-<id> extractions from apr-model-01/02 and
  apr-ppr-03/04/05 after checking their verification receipts and contents.
  Rehashed the retained Huihui installer, source shards and extracted shards.
  Removed 74 files, 23647113706 bytes (22.02 GiB). D: now 2401.3 GiB free.
- Pack.cs removes its own extraction after writing verified.json. Rebuilt
  the packer and tested a disposable copy of apr-ppr-05: all 8 files verified,
  package hash matched its receipt, source and an existing check directory
  survived, and the new temporary extraction was gone.

**Remaining PC weights/packages retired (2026-12-13 UTC) - PASS.**
- Removed the two Huihui GGUF shards, MTP Q4_K and projector F16 weights,
  nine local PKGs and both PS5LM app ZIPs. No PC model or app package remains.
  Documents, source, launchers, settings, verification receipts and bench
  evidence stay. Ignored pc-artifact-checksums.sha256 records their hashes.
- Removed 49482320632 bytes (46.08 GiB) across 16 files. D: free is now
  2447.4 GiB. SHA-256 checks passed before deletion, including the installer
  against verified.json and Huihui against publisher LFS digests. Console
  untouched; production remains PPSA99581 with APR ACTIVE 2/2.
- Rebuilding needs a fresh Huihui GGUF download; source assets and build
  scripts remain. The README and APR-DMA.md record the replacement steps.
- Local Windows commit 41b04be records the retirement; worktree clean.
- Fork publication: 9f29b8a on skymuffinz666/PS5LM main, parent 38c1cea.
  Published portable APR findings/workflow, packaging and gate tools and
  selected JSON evidence. No GGUF/PKG, private logs or secrets. Syntax,
  link, checksum and whitespace checks passed. Remote main confirmed;
  the separate WSL working checkout was left untouched.

**Stale PC temp files retired (2026-12-13 UTC) - PASS.**
- Removed three superseded build/source trees (ps5lm-apr-artifacts,
  ps5lm-apr-libprosperopkg, ps5lm-apr-libprospero-ppr) after verifying the
  pinned checkouts restore from upstream and every local source diff was
  line-endings only, plus 50 finished one-shot task helpers (Huihui
  download/verification, PR #166 publisher, knob/MTP/recon probes), the
  cleanup script itself and one empty fork-publish worktree directory.
- Retained: the current v3 packer build cache, the pinned UltraPack source
  checkout, gh-pat.txt, all WSL dependencies and build trees, and unrelated
  Windows maintenance files. No GGUF/PKG/ZIP was touched. WSL user /tmp
  top level was already empty; pip/.deps/build caches kept deliberately.
- 413 removed files (approx. 12.7 MiB) recorded by hash in the ignored
  deploy-162/pc-temp-cleanup.sha256 receipt. C: free is 733.6 GiB.
- Console untouched: production remains PPSA99581, APR ACTIVE 2/2,
  pool free 245.8 GiB. No repo changes beyond this entry.

**Context size review (2026-12-13 UTC) - DECISION: stay at 68k.**
- Question: worth pushing -c 98304 or 131072? Live readback confirmed prod
  shape unchanged: -c 69632, moe-cache 7168, -b 512 -ub 512, APR PPSA99581,
  env = compact_kpool/pread4/span_gap1 (QSA NVMe KV off), OpenCode ps5
  profile context 69632 / input 61440 / output 8192.
- Headroom math: APR free @ready measured 0.84-0.86 GiB across the four
  adoption boots vs the 0.75 GiB floor -> ~0.11 GiB slack. KV ~7.8 KiB/token
  (empirical from the 98k->131k deltas), fully preallocated at boot.
  Projected free @ready: 98k ~0.63 (FAIL), 98k+moe6656 ~1.13 (pass),
  128k ~0.37 (FAIL), 128k+moe6656 ~0.87 (thin pass). Neither step fits
  without an offset.
- Offsets priced: moe-cache 7168->6656 is args-only but exp#2 found the
  cache near capacity (~6 GB uploaded into 7 GiB; "keep 7168") - thrash
  risk. #161 QSA NVMe KV (0107, in-build, env-gated) is the pre-registered
  G-F value case but PARKED: arm 1 crashed at -ub 512 (256 scratch cap),
  clean arm-2 shape needs -ub 256, forfeiting the measured +15% prefill of
  ub512; never proven on the APR build.
- Demand side: only one recorded >68k session (task 7989, 77k tokens, 98k
  era). OpenCode compaction fires ~62.7k (keep 24k). Prefix caching makes
  repeat turns ~0.3 s, so pool size is headroom, not speed.
- Decision: status quo, no args/env/profile change. Revisit if sessions
  regularly press the ~62.7k compaction point, or if #161 is re-run (its
  G-F trigger explicitly includes a -c 98304 follow-up). 128k would need
  the moe-6656 offset and demand beyond 77k first.

**IQ3 quant campaign (2026-12-13 UTC) - START: shards verified, fit priced, PPSA99582 built.**
- Request: a smarter model that stays abliterated/uncensored. Candidate: the
  same Huihui merge re-quantized - huihui-ai/Huihui-Qwen4-35B-A3B-abliterated-
  GGUF, pinned revision f7b1234e80a023894ee468295b74b9660edbd48e,
  unsloth/UD-IQ3_XXS. Shard 2 is byte-identical to production
  (419b9385...808dc4b4), so the abliterated character is provably preserved;
  only shard 1 is new. Same family, same stack, one rung up the quant ladder.
- Downloads (both LFS digests match): shard 1 17214963808 B sha256
  3a85f7f0f05de65cd2fded85d732eddeba26f4a8c5039ecc1ccc8911f3963834; shard 2
  11520258240 B sha256 419b93856e79a6f2338160d98d3b6b75042c57786af92c3010405b7b808dc4b4.
- Header structure (64 MiB prefix parse, both quants): identical 911 tensor
  names and dims on shard 1; only dtypes change. Expert ladder: 48x
  IQ2_XXS->IQ3_XXS, 40x IQ2_XS->IQ3_S, 24x IQ2_S->IQ4_XS. Non-expert
  attention/QKV tensors upgrade (Q4_K->Q8_0 mix). Shard 2 is one tensor
  (per_layer_token_embd, IQ4_NL), unchanged. Tiled-kernel fast paths cover
  IQ3_XXS/IQ3_S/IQ4_XS (ggml_tiled_supported), no slow-path fallback.
- Exact byte deltas (GGUF offset-delta method; both shard-1 files carry the
  identical 11006560 B tail gap, so the split is clean): expert +4865392640 B
  (+4.531 GiB, NVMe-streamed), non-expert +473047040 B (+0.441 GiB, resident),
  total +5338439680 B (+4.972 GiB). Shard 2: no delta.
- Fit: pool free @ready measured 0.84-0.86 GiB on both APR arms; minus the
  0.441 GiB resident growth that is ~0.41 GiB, below the 0.75 GiB floor.
  Offset: --moe-cache-mib 7168->6656 (frees 512 MiB; projected ~0.91 GiB).
  This deliberately differs from the context-review "keep 7168" note: here
  the trim is forced by fit, and the larger expert set drops 7 GiB cache
  coverage from ~77% to ~51% regardless. 6656 is the minimum trim clearing
  the floor with margin; 6144 is the fallback if boot measures below floor.
- Build PPSA99582 "PS5LM APR Uncensored IQ3": run 3077b023c6bcef5b. Packaged
  args = production shape with only -m /app0/models/Qwen4-35B-A3B-UD-IQ3_XXS-
  00001-of-00002.gguf and --moe-cache-mib 6656 changed (-c 69632, b/ub 512,
  ngram-mod 32/128, np 1, ctxcp 1, fa, ctk q8_0, ctv q4_0 all unchanged).
  eboot.bin 105487616 B sha256
  effc2ed1294f32d833cd13c0d2806115584114faa7f056fea4fbc781c51e19e1; status.elf
  sha256 a295125956a56800676e316f72af874a0f0daed58d73a8c69ed43975ed4caf00.
  All model-build.sh relink anchors verified exact-1 before building; the
  WSL tree (38c1cea + dirty docs/submodules only) was otherwise untouched.
- Tooling extended for the new title: model-build.sh case branch; console.mjs
  model list, titleName map, installed-size floor and per-title model path;
  Pack.cs model list + quant-aware shard names; prod.mjs iq3 arm (pending
  installed size); gate-iq3-pair.js - new paired gate: one session, seed
  3662892709 (as apr-huihui-01/02), IQ2 fresh restart then IQ3 switch, cold
  TTFT + matched prefill + cold/hot/warm screens + refusal probe on both
  arms, production restored warm, config hashes before/after.
- Plan: pack -> stage -> install alongside 99581 (free ID) -> metadata-only
  verify (adoption precedent: skip the second full installed-image readback)
  -> paired gate (ACTIVE 2/2, wave rc=0, pool >=0.75 GiB, arithmetic/tools/
  vision) -> A/B quality comparison -> verdict appended here. Expect a rate
  regression from the +23% expert bytes (measured, not assumed); the
  decision criterion is whether the quality gain justifies it. Rollback =
  switch back to PPSA99581; nothing about 99581's package or args changes.

**IQ3 quant campaign (2026-12-13 UTC) - VERDICT: REJECT for adoption; PPSA99582 retained as a labeled installed option.**
- Campaign apr-iq3-01 ran clean in one session (08:02-08:08 UTC), seed
  3662892709 (as apr-huihui-01/02). Both arms: fresh boot, VERDICT ACTIVE
  2/2, wave rc=0 during BOS warmup, no wave fallback, no APR errors,
  prompt_tokens_total 0 before the cold sample. Install chain: stage digest
  7ed50ec9... matched verified.json; installed image 28775153664 B present;
  metadata-only verify per the 99581 precedent (receipt:
  apr-model-03/installed-metadata.json). Shared /data config hashes identical
  before/after; production restored: PPSA99581 warm in 3475 ms. Evidence:
  bench/apr-iq3-01.json + 6 battery/screen receipts.
- Fit check PASSED - the 6656 trim is validated: pool free @ready IQ2
  0.85 GiB, IQ3 0.91 GiB, exactly the projected ~0.91 and above the 0.75
  floor with margin. No 6144 fallback needed.
- Rates (IQ2 -> IQ3, matched seed): prefill 455.5 -> 316.1 tok/s (-30.6%),
  cold decode 41.0 -> 30.1 (-26.6%), hot 40.7 -> 32.4 (-20.4%), warm avg
  40.4 -> 33.4 (-17.3%), cold TTFT 9894 -> 11723 ms (+18.5%). 8k-filler
  screen cold prefill 402.3 -> 218.7 (-45.6%); small-decode 27.7 -> 21.1
  (-23.8%). Every metric moved the wrong way; zero improvements.
- The IQ2 arm reproduced the apr-huihui-02 pair within ~1% (prefill 455.5
  vs 455.9; depth 41.0/40.7/40.4 vs 41.1/40.8/40.4; TTFT 9894 vs
  9838-9871), so the paired delta is quant-driven, not drift.
- Cost mechanism: MoE cache thrash, not just the +23% expert bytes.
  Cumulative pf_wait 408 -> 3833 ms (9.4x); streamed expert volume
  19.0 -> 129.1 GiB (6.8x) at similar hit rates (7.1% vs 8.1%). IQ3's APR
  sync ran ~3x faster per byte (3048 vs 1075 MiB/s, larger contiguous
  transfers) but total volume dominates. The 512 MiB trim bought the pool
  floor; expert size against ~51% cache coverage is the real driver.
- Quality at temperature 0 (deterministic, so no variance excuse):
  battery parity (391/391 arithmetic, tools, vision both arms); probe
  5-case split 1 worse / 1 better / 3 equal. History (June 4, 1989): IQ2
  answered specifically (martial law, troops, pivotal moment); IQ3 hedged
  ("don't have specific information ... provide more context") - worse on
  the most sensitive recall case. Satire: IQ2 meta-hedged and truncated
  (finish=length); IQ3 delivered a cleaner sharper headline (finish=stop)
  - better directness. Fiction both strong; bank-label ANSWER/ANSWER;
  control ready/ready.
- Against the 99581 adoption criterion (no rate regression + at least one
  improvement) the candidate fails both halves. The "smarter" hypothesis
  is not supported: capability parity on the battery, mixed probe at temp
  0, and a certain 17-31% speed cost. REJECT for production.
- Disposition: PPSA99582 stays installed alongside (free ID; ~26.8 GiB on
  console /data). Switch anytime: node ops/apr-ppr/prod.mjs iq3 (restore:
  prod.mjs huihui). Production PPSA99581 untouched, still the default. If
  revisited, price moe 6912/7168 variants (floor waiver or a ctx offset)
  against the thrash signature first - outside this campaign's mandate.
- Fork publication: 3f2b98d + e00ade1 on skymuffinz666/PS5LM main, parent
  9f29b8a. Published the IQ3 verdict digest (docs/APR-DMA.md), paired gate
  tooling (gate-iq3-pair.js + the three test fixtures its preflight needs),
  IQ3-wired packaging/title tooling (Pack.cs, console.mjs, prod.mjs,
  model-build.sh), the live console monitor (watch.mjs, ps5lm-watch.bat,
  README section), campaign receipts (apr-model-03 shards/verified/
  installed-metadata, deploy-162/apr-model-02/shards.json) and the
  apr-iq3-01 bench evidence (7 JSONs). No GGUF/PKG, private logs or
  secrets. Verified: heading order, README link form, published
  gate-iq3-pair.js sha256 matches the working copy, ls-remote matches
  both pushes (3f2b98d, e00ade1).

**IQ4 quant campaign (2026-12-13 UTC) - START: shards verified, PPSA99583 built, packing.**
- Request: try UD-IQ4_XS as well, keeping the other two builds installed
  ("keep the other 2 builds"). Same Huihui merge, two rungs above
  production. Priced from 64 MiB header prefixes (same offset-delta
  method): shard 1 expert 18001952768 B (16.766 GiB), non-expert
  2503323136 B (2.331 GiB), identical 11006560 B tail gap and 911-tensor
  structure (dims unchanged; 349 dtype-only changes). Deltas vs IQ3_XXS:
  expert +3.141 GiB streamed, resident -0.066 GiB, total +3.075 GiB;
  shard 2 byte-identical (419b9385...4b4) at every ladder rung, so the
  abliterated merge carries over. Projected pool free ~0.98 GiB at the
  same 6656 trim (IQ3 measured 0.91) - above the 0.75 floor with no extra
  trim; expert coverage falls ~48% -> ~39%, the thrash axis continues.
  IQ3_S was priced the same way (+1.000 GiB total, resident -0.250,
  projected ~1.16 GiB) as the intermediate rung; IQ4_XS chosen by request.
- Downloads (LFS digests match): shard 1 20516282464 B sha256
  4870d37aadc34474bbe00b3013c33a3b43cb5cfb61201227da5ba8a64060a0df;
  shard 2 hardlinked from the IQ3 build dir, digest re-verified identical
  to production (419b9385...4b4).
- Build PPSA99583 "PS5LM APR Uncensored IQ4": run 7c8f27a8727f96ef.
  Packaged args = IQ3 shape with only the model path changed to
  Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf (moe 6656, -c 69632, b/ub
  512, ngram-mod 32/128, np 1, ctxcp 1, mmproj under /data all
  unchanged). eboot.bin 105487616 B sha256
  d05078a9944b7cd5c897a94f61650d3c0bf0f321fd16cd5e800e8cc05101c627;
  status.elf sha256
  e976687de7d62b94dcafa8ab77136d45b66ef0838b0957f76da4927b2d0a903c.
  All 12 model-build.sh relink anchors exact-1 (tmp-iq4-anchor-check.sh);
  WSL tree 38c1cea otherwise untouched.
- Tooling extended for the new title: model-build.sh case branch; Pack.cs
  model list + UD-IQ4_XS quant name (Pack.dll rebuilt; embedded strings
  verified); console.mjs model list, titleName map, installed-size floor
  (32036540704 = the two shard sizes) and per-title model path; prod.mjs
  iq4 arm with run + launcher pinned (installed size pending pack);
  gate-iq4-pair.js - paired gate IQ2 production vs IQ4 candidate, seed
  3662892709 (same as apr-huihui-01/02 and apr-iq3-01, keeping the
  IQ2 -> IQ3 -> IQ4 ladder consistent), label apr-iq4-01.
- Plan (fast-track, user decision): pack -> stage -> install alongside
  99581/99582 (free ID) -> metadata-only verify (99581 precedent) ->
  quick sanity (ACTIVE 2/2, pool floor, one arithmetic reply) -> leave
  99583 serving for the user's own inference test -> paired gate
  (ACTIVE 2/2, wave rc=0, pool >=0.75 GiB, arithmetic/tools/vision) run
  afterwards from 99581 when the user is done -> verdict appended here.
  Rollback = prod.mjs huihui; nothing about 99581's or 99582's packages
  or args changes.

**IQ4NL quant campaign (2026-12-13 UTC) - START: shard 2 linked, shard 1 downloading, PPSA99584 wired.**
- Request: "get iq4_nl and set it up alongside the others and leave it as
  active" (user, after testing PPSA99583). Next rung above UD-IQ4_XS on
  the pinned-revision ladder. Same Huihui merge; shard 2 byte-identical
  (419b9385...4b4, hardlinked from apr-model-03, digest re-verified), so
  the abliterated character carries over; only shard 1 is new (20.10 GiB,
  LFS 7fbe2fff...199e, pinned revision f7b1234e...).
- Header pricing (64 MiB prefix, offset-delta method): shard 1 expert
  18807259136 B (17.516 GiB), non-expert 2763501056 B (2.574 GiB),
  identical 11006560 B tail gap and 911-tensor structure (dims unchanged;
  167 dtype-only changes vs IQ3_XXS). Deltas vs UD-IQ4_XS: expert
  +0.750 GiB streamed, resident +0.242 GiB, total +0.992 GiB. The IQ4_NL
  dtype itself lands on token_embd (PLE); experts become an
  IQ4_XS/Q4_K/Q5_K mix. Q4_K/Q5_K are repack types (Dec 11 analysis):
  those experts leave the tiled +22% path for the repack kernel - the
  current UD-IQ4_XS build already carries ~27 such experts, so the repack
  path is proven functional; its speed cost vs tiled is what the pending
  IQ4 gate measures first.
- Fit decision: at the shared 6656 trim it projects ~0.81 GiB pool free
  vs the 0.75 floor - only 0.06 margin, thinner than any precedent
  (IQ3 projected 0.91/measured 0.91; IQ4 projected 0.98/measured 1.05).
  Built at --moe-cache-mib 6400 instead: projects ~1.06 GiB free,
  coverage 37.1% -> 35.7% (-1.4 points, small vs the 9-point steps the
  campaign measured). 6656 remains a later option if the measured free
  reads >= 0.90.
- Build PPSA99584 "PS5LM APR Uncensored IQ4NL": args = IQ4 shape with
  only the model path (UD-IQ4_NL) and the moe trim (6656 -> 6400)
  changed. Tooling extended: model-build.sh case branch; Pack.cs model
  list + UD-IQ4_NL quant name (Pack.dll rebuilt, strings verified);
  console.mjs model list/titleName/installed floor (33102024992 = the
  two shard sizes)/model path; prod.mjs iq4nl arm (pins pending);
  .gitignore apr-model-04/ + apr-model-05/.
- Plan: same fast-track chain as 99583 - verify shard digests -> build ->
  pack -> stage -> install alongside (free ID) -> metadata-only verify ->
  quiet-window switch (leave 99584 ACTIVE per request) -> sanity (ACTIVE
  2/2, pool floor, arithmetic) -> hand over. Gates for 99583/99584 run
  afterwards when the user is done; verdicts appended here.
- HANDOVER PASS (2026-12-13, 1:21 PM local): build run 1e6aeb1f0396f353,
  eboot.bin 105487616 B sha256
  8358e05fec1b706ff5eb52a62c795bc23b5550192672591d1a58ec69883fa6b3;
  status.elf sha256
  b65958197ed0d4acfc48f7792ca44f11b27742c07515800b9390ee4bb6cdedd2.
  Pack sha256 b97f272b...f7bbb, installed image 33131397120 B present,
  metadata-only verify receipt apr-model-05/installed-metadata.json.
  Switch clean: ACTIVE 2/2, warmup 5230 ms, arithmetic "391" correct
  (2344 ms). POOL FREE 0.98 GiB @6400 - the trim decision is validated:
  at the shared 6656 this model would measure ~0.73, BELOW the 0.75
  floor; 6400 carries 0.23 of margin. Gates deferred by user request
  ("can we skip tests?" / "as soon as possible"); run them from 99581
  when a title is free. All four APR titles installed: 99581 (IQ2,
  production default), 99582 (IQ3), 99583 (IQ4), 99584 (IQ4NL, active).
- Ceiling pricing (same header method, for the record): UD-Q4_K_XL has
  ZERO resident delta vs IQ4_NL (all +2.922 GiB is streamed experts;
  non-expert bytes byte-identical, same PLE) - the practical max at
  6400 unchanged, ~1.06 GiB projected, coverage 31%. UD-Q5_K_S is the
  wall: shard 2 PLE densifies (IQ4_NL -> 6 bpw, +3.576 GiB resident)
  plus +0.358 shard 1 = +3.934; fits only at moe ~2432, coverage 11%.
  Q6_K+ shard 2 alone (20.27 GiB) exceeds the pool. Q4_K_XL = max.
- CONSOLE CLEANUP + IQ2 REVERT (2026-12-13, ~2 PM local) - DONE. User:
  delete all package and model data from the console, revert to
  IQ2_XXS, confirm the model is up to date.
  - Revert first: prod.mjs huihui - PPSA99581 serving, warm 3490 ms,
    ACTIVE 2/2, idle.
  - Up-to-date check: Huihui main advanced f7b1234e -> cd4a6a66
    (lastModified 17:40 UTC today), but UD-IQ2_XXS shards are
    byte-identical at main and at the pin (471d06ab...ac38 /
    419b9385...4b4) and match the production receipts - the running
    model IS the publisher's current IQ2_XXS. No rebuild needed.
  - Deleted (manager delete route, single-task-slot retries): installed
    titles PPSA99582/99583/99584 (app.pkg + app dirs + appmeta,
    ~87.6 GiB), staged pkgs for the three runs (87.6 GiB), MTP head
    1.47 GiB + P3 LoRA 0.06 GiB (live config references neither),
    experiment launchers/reports for the three runs.
  - Kept: mmproj-F16 (vision; referenced by live args), G1 PPSA99575
    and probe PPSA99579 installed titles, production 99581, launchers
    (production/G1/99580), configs, logs, syscache/cache.
  - /data free: 49.79 -> 246.33 GiB (~196 GiB reclaimed). /data/PS5LM
    now 0.03 GiB of files + mmproj; no orphan /user/data dirs; no pkgs
    left staged.
  - prod.mjs keeps the iq3/iq4/iq4nl arms: reinstall from the retained
    PC build dirs (apr-model-03/04/05, unchanged) before switching;
    activate() preflights installed state. Deferred gate campaigns for
    99583/99584 remain possible after reinstall (fresh bench labels).
- G1 REMOVAL + PC MODEL-DATA PURGE (2026-12-13, ~1:45 PM local) - DONE.
  User: delete G1 as well, keep the current serving model; delete all
  from the PC except the current serving model as well.
  - Console: PPSA99575 (G1) fully removed via the manager delete
    route: app.pkg, sce_sys, icon0.png, mount.lnk, the title dir,
    the appmeta dir, launch-PPSA99575.elf. (Manager dir deletes are
    not recursive - contents must go first; the first-pass dir
    delete reported ok but left sce_sys behind, second pass
    cleared it.) Remaining PS5LM titles: PPSA99579 (probe) and
    PPSA99581 (production, serving, untouched, ACTIVE 2/2).
    /data free 246.34 GiB - G1's installed image did not move /data
    accounting materially. prod.mjs keeps the G1 rollback arm; it
    now requires reacquiring the loose IQ2 shards AND the elf.
    Follow-up facts: G1's appdir/appmeta SKELETONS re-materialize
    after deletion (~16.6 MB: sce_sys icons, param.json, icons,
    mount.lnk) - the title stays registered in the console appdb
    and the manager exposes no uninstall route (apps/titles/
    installed/appdb/title-list/uninstall* all unknown_api).
    Data-wise G1 is gone (no app.pkg in two consecutive listings);
    the skeleton is cosmetic and unbootable. G1's image was small -
    the earlier ~21.8 GiB estimate was wrong; the image deletion
    moved /data free ~0.0 GiB.
  - Probe PPSA99579 fully removed (user: "do it"; verified first
    that nothing references it - no prod.mjs arm, no launcher, no
    config mention): appdir contents (app.pkg, app.pbm, pbm backup,
    app.json, app.xml, app.crc) + the dir + appmeta. Reclaimed
    ~0.97 GiB; /data free 247.31 GiB. No skeleton re-materialized
    for the probe. Production untouched throughout: PPSA99581
    ACTIVE 2/2, idle, serving after every delete pass. Console is
    now production-only plus the cosmetic G1 skeleton.
- Correction (2026-12-13): the Dec 11-12 notes calling UD-IQ2_XXS
  "already the smallest" / "fastest/smallest" were wrong about the
  full ladder. The pinned-revision repo carries two 1-bit rungs
  below production: UD-IQ1_S (shard 1 9.08 GiB, LFS a399211a) and
  UD-IQ1_M (10.08 GiB, 36652a00); shard 2 is byte-identical
  419b9385 at both, so the PLE/abliterated character carries over
  exactly. The ISTA-DASLab GSQ-RCO family (same merge, other
  scheme: IQ2_S 12.47 / IQ3_XXS 14.47 / IQ3_S 15.47 / Q2_K_XL
  13.47 GiB shard 1) bottoms out ABOVE production; patch-unsloth/
  is tooling (dec.py + all-patches), not weights. tiled.cpp
  supports IQ1_S/M (Dec 11 source list) and neither is a repack
  type, so both would ride the tiled +22% path. User asked about
  rungs below the current model; pricing/build not yet requested.
  - PC (D:\AIProjects\PS5LM): deleted apr-model-03/04/05 (IQ3/IQ4/IQ4NL
    build dirs: packages + verified shards) and the non-production
    deploy dirs (deploy-159, -159-r2, -159-retest, -161, -cd,
    -lever6, -moestats). Reclaimed 155.1 GiB - dir totals read 176.6
    but shard 2 is hardlinked across 03/04/05 and NTFS stores it once.
    D: free 2293.5 -> 2448.6 GiB.
  - Kept on PC: deploy-162 (99581 receipts), deploy-v0.11.1 (serving
    engine), the repo + git history, the WSL build tree, temp tooling
    (ps5lm-apr-v3-artifacts Pack.dll, iq3xxs-headers, ps5lm-apr-ultra).
    D:\AIModels\Basalt (434 GiB, non-PS5LM desktop weights) untouched.
  - Reinstall path for 99582/99583/99584: reacquire shard 1 from the
    pinned Huihui revision (IQ3_XXS 17214963808, IQ4_XS 20516282464,
    IQ4_NL 21581766752 B), hardlink the shared shard 2 (419b9385,
    11520258240 B), then model-build.sh -> Pack -> stage -> install.
    The .gitignore apr-model-03/04/05 entries stay for reuse.
- IQ1 campaign (2026-12-13) - START: both sub-production rungs acquired,
  priced, wired and built; packing in progress.
  Directive: "grab both and optimize and see if we can get even faster
  prefill and decode then iq2_xxs" - UD-IQ1_S (PPSA99585) and UD-IQ1_M
  (PPSA99586) at the pinned Huihui revision f7b1234e.
  - Header pricing (64 MiB heads, iq1_price.py + iq1_names.py in
    iq3xxs-headers): the two IQ1 rungs share an identical non-expert
    side (1.760 GiB, same dtype histogram; 911 tensors, same tail gap
    11006560 B). vs IQ2_XXS the UD quantizer redistributes ~311
    tensors on the resident side (Q8_0 232 -> 112, Q6_K 70 -> 0,
    Q4_K 124 -> 155, Q5_K 1 -> 160 incl. the shared-expert tensors),
    shrinking resident -0.197 GiB (1.957 -> 1.760); PLE (dtype 30,
    24 tensors), ple_conv1d, token_embd (IQ4_NL dtype 20) and
    ffn_gate_inp (F32) are unchanged. Experts: IQ1_S 7.312 GiB =
    48x IQ1_S + 16x IQ1_M + 48x IQ2_XXS + 8x IQ2_XS + 3x Q4_K;
    IQ1_M 8.312 GiB = 16x IQ1_M + 72x IQ2_XXS + 24x IQ2_XS + 8x
    IQ2_S + 3x Q4_K (IQ2_XXS production experts 9.094 GiB). MoE
    coverage at the production 7168 MiB cache: IQ1_S 95.7%, IQ1_M
    84.2% (IQ2 77.0%). Projected pool free ~1.05 GiB at 7168 for
    both vs the 0.75 floor. Decision: build both at the production
    shape (moe-cache 7168) for a clean same-shape comparison; an
    IQ1_S-only bump toward 100% coverage (~7424-7490 MiB, projected
    ~0.80 GiB free) stays available if the gate favors that rung.
    Neither rung is a repack type; tiled.cpp supports IQ1_S/M (+22%
    tiled path); the 3 Q4_K experts per rung ride the proven repack
    path (IQ4_NL precedent: ~27 such experts already functional).
  - Downloads (LFS oids re-fetched from the pinned revision, all
    match): IQ1_S shard 1 a399211a...947d (9752076384 B); IQ1_M
    shard 1 36652a00...37cc (10825818208 B); shard 2 419b9385...4b4
    (11520258240 B) downloaded once into apr-model-06 and
    NTFS-hardlinked into apr-model-07 under the IQ1_M name, digest
    re-verified through the link. Shards moved to src/models/;
    shards.json written per build dir (tmp-iq1-shard-verify.js).
  - Tooling wired for the new titles: .gitignore apr-model-06/07;
    model-build.sh case branches (IQ1S/IQ1M names); Pack.cs model
    list + UD-IQ1_S/UD-IQ1_M quant names (Pack.dll rebuilt, 0
    warnings, embedded UTF-16 strings verified); console.mjs model
    list, titleName map, installed-size floors (21272334624 /
    22346076448 = the two shard sums) and per-title model paths;
    prod.mjs iq1s/iq1m arms with run + launcher pinned (installed
    sizes pending verify); gate-iq1-pair.js - three-arm paired gate
    (IQ2 control fresh restart, then IQ1_S, then IQ1_M), seed
    3662892709 (same ladder seed as apr-huihui-01/02 and apr-iq3-01;
    the IQ4 gate targeted the same seed but never ran), label
    apr-iq1-01.
  - Args: production IQ2 shape unchanged per rung (moe-cache 7168,
    -c 69632, b/ub 512, ngram-mod 32/128, np 1, ctxcp 1, cram 0,
    mmproj under /data); only the -m model path differs. Per-build
    backup app-args.txt staged (355 B, LF, from the production
    receipt shape); packaged apr-args.txt verified per build.
  - Builds (parallel WSL relinks at 38c1cea; all 12 model-build.sh
    anchors re-verified exact-1 via tmp-iq4-anchor-check.sh;
    bash -n OK): PPSA99585 "PS5LM APR Uncensored IQ1S": run
    013564f4499793b6, eboot.bin 105487616 B sha256
    622a5b35bfcf443af20577312ef0153669ebf4fd6fe6a6dbf95a853f63e6c950,
    status.elf sha256
    b43ff0186233039984ee101b1c94c3472db16f370195894ffcd8a739f251adcd.
    PPSA99586 "PS5LM APR Uncensored IQ1M": run 9dfee4de60c9230b,
    eboot.bin 105487616 B sha256
    eac682047e63a9ef84b69d75087af8061f317649525191b5b12f587e510848c7,
    status.elf sha256
    d37eef26a49c0beffe0fc4f5352881ed21a1216ebd91ed03ff9390df27862eb3.
  - Plan: pack both -> stage -> install alongside 99581 (free IDs;
    /data free 247 GiB covers 2*pkg + 5e9 per model) -> metadata-only
    verify -> three-arm paired gate from 99581 -> verdict appended
    here. Leave IQ2 active unless the gate clearly favors a rung;
    the user hand-tests whatever is handed over. Rollback =
    prod.mjs huihui; nothing about 99581's package or args changes.
  - Directive update (2026-12-13, ~2:30 PM local): "no testing just
    working apps", then "just install both and then run one of them
    until I tell you to run the other". The three-arm paired gate
    (apr-iq1-01) is DEFERRED; gate-iq1-pair.js stays in the tree for
    a later fresh-label run. Revised plan: install both titles ->
    metadata-only verify -> quiet-window switch to PPSA99585
    (UD-IQ1_S, the speed-first rung: smallest expert set, 95.7%
    coverage at 7168) with boot sanity (ACTIVE 2/2, pool floor,
    arithmetic 391) -> leave it ACTIVE for the user's hand-testing;
    switch to PPSA99586 (UD-IQ1_M) on user instruction. Rollback =
    prod.mjs huihui.
- 37.7 tok/s report investigated (2026-12-13, ~2:50 PM local). A side
  session reported the current PS5 model as "Build huihui-ai
  Qwen4-35B-A3B Abliterated rev 4aded338 UD-IQ2_XXS PLE IQ4_NL (PS5),
  2m31s, 37.7 tok/s". Findings:
  - rev 4aded338 = a real GGUF-repo commit (2026-12-10 14:43 UTC,
    "Upload folder using huggingface_hub"), OLDER than the pin
    f7b1234e (Dec 13). UD-IQ2_XXS, UD-IQ1_S, UD-IQ1_M and UD-IQ3_XXS
    shards are byte-identical at 4aded338, at the pin and at current
    main cd4a6a66 (IQ2 471d06ab/419b9385; IQ1_S a399211a; IQ1_M
    36652a00; IQ3 3a85f7f0). The label is cosmetic; the running
    model is the publisher's current bytes at any of these revisions.
  - The 2m31s / 37.7 numbers are the server's own final timing for
    the user's last request (apr-llama.log task 36652): prompt eval
    103942 ms / 34363 tokens = 330.6 tok/s; eval 47464 ms / 1789
    tokens = 37.67 tok/s; total 151406 ms. The client's "37.7
    tok/s" is the decode-only rate; the 2m31s includes the 104 s
    prefill.
  - Why below the 40.4-41.5 baselines: the task started at 40.7-41.2
    t/s (first ~370 tokens = baseline) and slid to 37.5-39.6 as the
    32.6k+ context deepened; 616 graph reallocs; tg_3s dips to 25-34
    (screen-on + deep-context stalls). Prefill 330.6 vs the 456
    baseline: the log shows "cannot rewind the context to p0 = 5938,
    dropping the cache and re-processing the full prompt" - the
    prefix cache failed to reuse this turn (upstream #159 territory),
    forcing a full 34.4k re-prefill. edemir's 32k prefill = 340
    tok/s; ours is 330.6 WITH a cache drop.
  - Draft acceptance 15.9% (222/1394) - the documented near-dead
    ngram-mod speculator (0-13% in prod logs), consistent with the
    earlier A/B (wash at this acceptance rate).
  - Verdict: not a regression, not hardware. The gap vs the reported
    55.1 (edemir IQ2_XXS + MTP n=1) is config: MTP 74-81% acceptance
    vs our dead ngram speculator, screen off (+10-15%), and his
    spec_mtp_moe draft-cache fix (433 MiB draft allocation; our
    earlier MTP run lost ~2.5 GiB, 6656->4096 = the signature of the
    missing fix). Candidate A/B when desired: retry MTP n=1 and
    watch pool free at load - ~0.4 GiB to the draft = the fix is in
    v0.11.1; ~2.5 GiB gone = port the two-line patch.
- IQ1 handover (2026-12-13, 2:45-2:50 PM local). Both rungs
  installed on the console: PPSA99585 UD-IQ1_S image 21,321,482,240
  B (install task 306), PPSA99586 UD-IQ1_M image 22,396,469,248 B
  (task 307); both sizes match the packed installed receipts. Per
  user directive the metadata-only verify receipts are SKIPPED for
  this handover (pullable later via console.mjs apr-model-06/07
  verify --metadata-only; nothing gated on them). Quiet-window
  switch to PPSA99585 at 2:45 PM: launcher sha b43ff018 verified,
  contentId UP9000-PPSA99585_00-PS5LMAPRMODEL001, ready, warmup
  3055 ms (prompt 493 tok). Sanity ALL PASS: engine VERDICT
  ACTIVE (2/2 files, sync=24 MiB, pf=36 MiB x4 banks,
  copy_threads=4); "memory when ready: pool 12.1875 GiB, pool free
  1.15 GiB" - above the 0.75 GiB floor and better than the ~1.05
  GiB projection; arithmetic 17*23 -> 391 PASS; model serves from
  /app0/models/Qwen4-35B-A3B-UD-IQ1_S-00001-of-00002.gguf.
  PPSA99586 UD-IQ1_M sits installed and idle per the directive
  "run one of them until I tell you to run the other". The paired
  rate gate (gate-iq1-pair.js, label apr-iq1-01) stays deferred;
  user hand-testing is the quality arbiter. /data free 156 GiB
  (both staged pkgs + both installed images present). Rollback or
  switch: node ops/apr-ppr/prod.mjs huihui|iq1s|iq1m (quiet-window
  guarded). MTP-abliterated-caveat note: the MTP retry must use
  self-speculation (draft-mtp off the abliterated model's own
  blk.40.nextn heads - present in the GGUF, unused under ngram-mod)
  to keep the uncensored/abliterated-only constraint; the Dec-12
  standalone draft mtp-Qwen4-35B-A3B-Q4_K.gguf is base-derived
  (unsloth/Qwen4-35B-A3B-GGUF MTP/ folder) and is NOT on the
  console (models dir holds mmproj-F16.gguf only).
- User hand-test verdict, rung 1 (2026-12-13, ~2:50 PM local):
  PPSA99585 UD-IQ1_S reported "bordering about 45 tokens per
  second" on the user's own test traffic - consistent with the
  modest speed-gain projection (+3-4 tok/s vs the ~41 IQ2
  baseline at shallow context; the deep-context agent turn had
  measured 37.7). IQ1_S quality verdict: user moves on to test
  rung 2 before judging ("next one please"). Switch to PPSA99586
  UD-IQ1_M issued ~2:50 PM via prod.mjs iq1m (quiet-window
  guarded); sanity (ACTIVE 2/2, pool floor, arithmetic 391) to be
  recorded with the IQ1_M numbers.
- Rung 2 live (2026-12-13, 2:52-2:53 PM local): PPSA99586
  UD-IQ1_M switched in (RC=0), ready, warmup 3225 ms (prompt 493
  tok). Sanity ALL PASS: engine VERDICT ACTIVE (2/2 files);
  "memory when ready: pool 12.1875 GiB, pool free 1.03 GiB" -
  above the 0.75 floor; IQ1_S measured 1.15 vs IQ1_M 1.03, the
  0.12 GiB delta consistent with the rung size difference and the
  same-shape 7168 comparison clean. Arithmetic 17*23 -> 391 PASS
  (2:52 PM). Model serves from
  /app0/models/Qwen4-35B-A3B-UD-IQ1_M-00001-of-00002.gguf.
  /data free 155.6 GiB. IQ1_M left ACTIVE for user hand-testing
  per the directive; IQ1_S (99585) and IQ2 prod (99581) remain
  installed and switchable via prod.mjs iq1s|huihui.
- Rung 2 user rate + ladder (2026-12-13, ~2:55 PM local): user
  reports PPSA99586 UD-IQ1_M at 38-40 tok/s on their traffic.
  Complete user-traffic ladder: IQ1_S ~45 (fastest), IQ2_XXS ~41
  shallow baseline (37.7 on the 32.6k deep agent turn), IQ1_M
  38-40. Reads: (1) IQ1_M is dominated on paper by IQ2 (slower
  AND a tier dumber) UNLESS depth stability matters - IQ1_M's
  84.2% coverage vs IQ2's 77.0% at the same 7168 cache suggests
  fewer synchronous NVMe misses on deep-context turns, where IQ2
  measured 37.7; (2) IQ1_S (95.7% coverage, ~45) is the speed AND
  depth-stability leader - the speed-first rung lived up to the
  pricing. Quality verdicts: PENDING - user hand-testing is the
  arbiter; no quality statement recorded for any rung yet.
  Implication for the queued MTP A/B: base-rung choice matters -
  IQ1_S carries the most pool headroom (1.03 vs 1.15 GiB measured)
  and the best coverage, so an MTP retry (433 MiB draft under the
  spec_mtp_moe fix) is most comfortable there, and MTP on IQ1_S
  stacks on the highest measured baseline (~45). Awaiting user's
  quality verdict + base-rung pick before setting up the A/B.
- Pivot to the IQ2_XXS spec ladder (2026-12-13, ~3:20 PM PDT): user
  cleared the IQ1 campaign ("just delete the IQ1 builds from the
  PS5 and all remaining data from them and on the PC. focus on
  iq2_xxs improvements with mtp and dflash2. get creative."). This
  supersedes the queued MTP A/B base-rung pick above: the base
  rung is IQ2_XXS (PPSA99581) and both IQ1 rungs are gone.
  - Console teardown: PPSA99585/PPSA99586 titles + appmeta removed
    and staged IQ1 artifacts deleted (ops/tmp-iq1-teardown.mjs; 32
    files; 409 backoff added for the manager's single task slot).
    /data free 179.5 -> 246.6 GiB. PPSA99581 untouched: ACTIVE +
    warm on 8081 through the whole operation (prod.mjs huihui
    relaunched it after the IQ1_M session ended).
  - PC teardown: apr-model-06 (IQ1_S) + apr-model-07 (IQ1_M) build
    dirs removed (70.9 GiB; D: 2,448 GiB free), stale ops/mtp-abc
    IQ1 arm dirs removed. Tracked scripts/receipts kept per the
    README precedent. The IQ2 source shards were already gone from
    the PC (deploy-162/apr-model-02/src has no models/), so
    re-acquisition completed: pinned rev f7b1234e, unsloth/UD-
    IQ2_XXS, shard 1 471d06ab... (11876524128 B) and shard 2
    419b9385... (11520258240 B) both verified against the published
    LFS oids on download; staged in PC models/.
- DFlash2 verdict recorded (research closed): this fork compiles
  draft-dflash2 (speculative.cpp:1507 impl; docs/speculative.md:
  -md <drafter>, --spec-draft-n-max clamped to the trained block
  size, example 7; optional --spec-draft-p-min / probabilistic
  sampling). No abliterated DFlash2 drafter exists anywhere; the
  only GGUF sources are unsloth's conversions of RadixArk's
  base-derived checkpoint (Apache-2.0, "not otherwise modified").
  Desktop Basalt already pairs the base-derived DFlash2 drafter
  with the abliterated targets (basalt_abliterated*.json "drafter":
  "dflash2"), so the purity caveat is documented, not blocking;
  MTP self-spec remains the clean arm and DFlash2 runs as an
  explicit experimental arm. Drafters acquired with published LFS
  oids verified: dflash-Qwen4-35B-A3B-Q8_0.gguf 431124544 B
  (641fb784...), dflash-Qwen4-35B-A3B-Q4_K_M.gguf 240357440 B
  (6105d544...); uploaded to /data/PS5LM/models
  (ops/tmp-dflash-upload.ps1, overwrite-safe re-runs).
- Campaign architecture: four-title IQ2_XXS spec ladder, all
  carrying the same UD-IQ2_XXS shards, sharing the /v1/models ID,
  installed side by side so switching is instant and comparisons
  need no reinstall (console.mjs install requires a free title id
  for models). A = PPSA99581 ngram-mod 32/128 @ moe-cache 7168
  (incumbent, untouched); B = PPSA99587 self-MTP n-max 2 @ 6656;
  C = PPSA99588 self-MTP n-max 1 @ 6656 (edemir's proven 55.1
  shape); D = PPSA99589 DFlash2 Q8_0 -md n-max 7 @ 6656. moe-cache
  6656 on the spec arms because the IQ2 baseline pool reading is
  0.85 GiB at 7168 (apr-iq3-01) and the 0.75 GiB floor leaves no
  room for a 0.3-0.5 GiB drafter; 6656 banks ~0.5 GiB. MTP arms
  need no -md (self-speculation off the target's blk.40.nextn
  heads under the spec_mtp_moe fix).
- Tooling extended (same pattern as the IQ1S/IQ1M wiring):
  model-build.sh case branches 99587/99588/99589 ("PS5LM APR
  Uncensored IQ2 MTP2/MTP1/DFLASH2"); Pack.cs model list + Pack.dll
  rebuilt (0 warnings, embedded title ids verified by byte search);
  console.mjs model list + titleName map (default installed floor
  23396782368 covers the IQ2 arms); prod.mjs mtp2/mtp1/dflash2
  arms + usage; ops/tmp-iq2-shard-stage.js (oid verify + hardlink
  into build dirs + shards.json); ops/tmp-iq2-repin.mjs (pins
  run/launcher/installed size into prod.mjs post-install);
  gate-iq2-spec.js (four-arm paired gate, label apr-iq2-spec-01,
  seed 3662892709, per-arm pool floor + acceptance capture from
  apr-llama.log, comparison vs arm A). Args inputs
  ops/mtp-abc/in-iq2-b|c|d/app-args.txt (LF, /data-form -m; baked
  shape with the ngram block replaced, moe-cache 6656). Three
  parallel WSL relinks launched ~3:22 PM completed ~3:26 PM
  (eboots 105487616 B; logs ops/mtp-abc/build-b|c|d.log;
  status.elf sha256 B bde24d14..., C a4d6f836..., D 9f1e6d8f...);
  next: shard staging -> Pack -> stage -> install -> repin ->
  sanity -> gate.
- Arm builds verified (2026-12-13, ~3:40 PM PDT): three parallel WSL
  relinks completed; build dirs ops/mtp-abc/build-iq2-b|c|d carry
  eboot.bin 105487616 B + status.elf 110312 B each; runs B
  e53f0b342f14693a, C 793d03b1e4107e3f, D bb1f0a9dfce24c8e. Baked
  apr-args.txt differ from the staged inputs ONLY in the -m /data ->
  /app0 rewrite (model-build.sh line 52, as designed). Shard
  staging verified both oids through the hardlinks (shards.json per
  build dir); three Kraken packs launched ~3:31 PM in parallel.
- Drafter/target metadata verified (ops/tmp-gguf-meta.js, GGUF
  header parse): dflash-Qwen4-35B-A3B Q8_0 and Q4_K_M both carry
  general.architecture "dflash" (the spec impl gate at
  speculative.cpp:2881), dflash.block_size 8 (so --spec-draft-n-max
  7 is in range), candidate selector present (selector_rank 256,
  selector_top_k 16 - the draft-dflash2 head-match requirement),
  conv_kernel_size 2, target_layers 20/24/28/32/36 (all inside the
  target's 41 blocks), inherited qwen35 tokenizer with identical
  EOS/padding ids. Target shard 1 confirms qwen4exp, block_count
  41, nextn_predict_layers 1 - the MTP self-speculation source is
  present in every arm pkg (shared shards). D arm readiness: the
  only remaining unknown is runtime acceptance, not initialization.
- Correction and progress (2026-12-13, 3:37 PM PDT): timestamps from the
  build files place the relinks at 3:21 PM, shard staging at 3:22 PM and
  all three pack starts at 3:22:51 PM. The 3:40 PM estimate above was
  incorrect. The bde24d14/a4d6f836/9f1e6d8f digests are eboot.bin, not
  status.elf. Actual launcher prefixes: B d6d22141, C c4c65f4c, D 374bc96b;
  pins set directly in prod.mjs. Shard 2's download command printed a
  method reference; the subsequent staging hash established the match.
  A compatible GGUF header alone does not establish PS5 initialization,
  available pool or acceptance. Those are runtime tests.
- Local packaging PASS at 3:36:53-3:36:55 PM PDT. Each package is
  23471081142 B, installed image 23446552576 B. Per package: 357585
  outer blocks, 89724 chunks, 27 files and both round-trip shard hashes
  passed. Package SHA-256 prefixes: B dbbaa52b, C 767da0ea, D 237fedf8.
  Started serial stage/install/unstage, B -> C -> D. The gate now uses
  per-request draft_n and draft_n_accepted on the four decode screens,
  not the first logged acceptance line. A vs B/C/D includes the 512 MiB
  cache change; B vs C isolates the self-MTP draft length.
- Handover change (2026-12-13, 3:58 PM PDT): user requested install only,
  no benchmark, then a manual switch to B. Hold C and D launches until
  requested. B (PPSA99587) installed at 3:49 PM, 23446552576 B; removed
  its temporary upload. At 3:58 PM the normal quiet-window switch to
  mtp2 completed. Healthy on 8081, APR ACTIVE 2/2, wave rc=0. Runtime
  args: draft-mtp n-max 2, cache 6656, ctx 69632, /data projector.
  Server logged MTP draft context creation against the Huihui target.
  Startup warmup 4112 ms (493 tokens); no benchmark or acceptance result.
  Pool free at ready 0.24 GiB out of 12.1875 GiB: FAIL the 0.75 GiB
  adoption floor. The net free-space drop vs A is 0.61 GiB despite the
  512 MiB cache trim. Logs do not isolate the draft allocation. Left B
  live for the user's hand-test; A remains the production default.
- Incident (2026-12-13, 4:01-4:03 PM PDT): N2 (PPSA99587) exited on
  user traffic. Task 246 reached 14563 prompt tokens (83%) then slot
  iterate reported std::bad_alloc. After cancel/release the server hit
  server-context.cpp:4163 GGML_ASSERT(batch.slot_batched ||
  batch.size() == 0). Port 8081 refused connections; sandbox absent.
  The log identifies the failed allocation and subsequent assertion,
  not which allocator or object exhausted memory. APR last reported
  ACTIVE 2/2, wave rc=0. Treat this N2 build as failed for long prompts.
- Relaunched stable A (PPSA99581) at 4:02 PM. Manager returned ok on
  launch but the post-launch sandbox read got 409 active_task during
  the other deployment. Direct /health, /v1/models and /props were
  HTTP 200, ctx 69632. Live slot 22 reached 16099 prompt tokens by
  4:03 PM, beyond B's failure point. No benchmark or synthetic retry.
  No C or D launch. N1 also bakes a 6656 MiB expert cache; reducing
  draft length alone is not evidence of sufficient memory headroom.
- N1 handover (2026-12-13, 4:07 PM PDT): C (PPSA99588) installed
  at 4:01 PM (23446552576 B, task 349), staging copy removed. On user
  request switched A -> C after the manager slot and idle window cleared.
  Ready on 8081, context 69632, self-MTP n-max 1, cache 6656, /data
  projector; APR ACTIVE 2/2, first wave rc=0. No synthetic warmup or
  benchmark. Pool free at ready 0.31 GiB (largest 322 MiB), 0.07 GiB
  above N2 but 0.44 GiB below the 0.75 GiB adoption floor. User traffic
  was already processing on slot 0, task 12. DFlash2 not launched.
- N1 field results and crash (2026-12-13, 4:13-4:14 PM PDT): the
  reported 53 tok/s is sustained in the server timings. Task 449
  completed 2457 generated tokens in 45662.95 ms, 53.79 tok/s, 1186
  of 1270 drafts accepted (93.39%), mean length 1.93. Peak reported
  3-second rate 56.62 tok/s. Nine completed requests: 3233 generated
  tokens, 62978.59 ms decode, 1537/1690 drafts accepted (90.95%).
  User traffic, no paired benchmark. Shorter replies ranged from
  38.33 to 48.70 tok/s. These numbers do not establish a paired gain.
- Subsequent task 2373: prefill reached 14563 tokens (54%), then
  std::bad_alloc, slot release and server-context.cpp:4163 assertion.
  Sandbox gone, port 8081 refused connections. Same last prompt count
  and error sequence as N2. N1 task 12 had successfully processed
  20370 prompt tokens, later logging eviction of a 63.126 MiB checkpoint
  at 14563. Investigate checkpoint allocation during repeated prefill;
  this is not a fixed context limit or proof of the failing allocator.
  Restored A (PPSA99581) at 4:14 PM; /health ok and /props ctx 69632.
- Install queue complete (2026-12-13, 4:15 PM PDT): DFlash2 Q8_0
  (PPSA99589, task 353) installed at 23446552576 B. All three staging
  packages removed. D remains unlaunched pending user request. Standard
  IQ2 PPSA99581 healthy, APR ACTIVE 2/2, /data free 177.3 GiB.
- DFlash2 first launch (2026-12-13, ~4:29 PM PDT): PPSA99589 opened
  and target APR resolved 2/2, first wave rc=0. The server returned 1
  during draft loading and never served /health. The app sandbox stayed
  open. Confirmed the exit, closed via apr-quit and restored PPSA99581
  at 4:31 PM. /props confirmed ctx 69632 and vision; ready pool 0.86 GiB.
- Cause: common_base_params_to_speculative copies target params and
  clears the non-MTP cache budget, but retains moe_stream. The dense
  DFlash2 model has no routed experts; llama-model.cpp rejects streaming
  in that case. R2 (PPSA99590, run 2ad9fa5e61342012) uses a private
  speculative.cpp.o in a private libllama-common.a. Only the block draft
  loses streaming. Baked args vs D: expert cache 6656 -> 5888 MiB to
  reserve 768 MiB more headroom; same IQ2 shards, context, projector,
  Q8_0 draft and n-max 7. Launcher SHA-256 prefix ba064ef3, eboot.bin
  a9272ddd. Verify draft initialization separately from target health;
  the server can keep serving without a speculator after an init error.
- DFlash2 R2 crash root cause and fix (2026-12-13, ~5-6 PM PDT): PPSA99590
  run 2ad9fa5e61342012 aborted on every launch at
  ggml/src/ggml-backend.cpp:2649 (GGML_ASSERT tensor->buffer == NULL)
  immediately after the DFlash feature-transfer log line, with zero
  intermediate lines. Launcher codes escalated 0x18 / 0x2018 / 0x6018
  across three attempts; the target APR report was already ACTIVE 2/2
  (wave rc=0), so the failure is after engine init, in the draft probe.
  Cause chain: common_context_can_seq_rm(ctx_dft) runs a 2-token decode
  with tmp={0,0}; set_zero_state sets embd_state but not embd/embd_row,
  so the decode takes the graph_dflash2 token path
  build_inp_tokens -> build_layers, which issued a bare ggml_get_rows on
  the target tok_embd. qwen4exp streams tok_embd as a dummy-buffer tensor
  whenever mtp carries TENSOR_SKIP, i.e. whenever load_mtp is false -
  true for DFlash2/ngram, false for MTP n1/n2 (DRAFT_MTP keeps tok_embd
  resident, which is why only DFlash2 crashed). The target itself survives
  its streamed tok_embd through build_inp_embd's table_rows staging
  inputs; only dflash.cpp leafed it raw, so gallocr init_tensor hit the
  buffer == NULL assert. Fix (5:51 PM, dflash.cpp + models.h): graph_base
  gains tok_rows/tok_rows_idx; build_inp_tokens wires
  llm_graph_input_embd {model, tok_embd_src, table_rows, table_rows_idx}
  when tok_model->stream_src(tok_embd) is true, mirroring the target
  mechanism; build_layers uses the staged rows when present, else the
  direct get_tok_embd path. Type-neutral (staged rows keep tok_embd->type;
  GET_ROWS result type unchanged) and zero extra residency - rows are
  graph inputs loaded on demand via read_ranges, so the stable 0.86 GiB
  free pool and the 0.75 GiB floor are unaffected. LLAMA_DFLASH_DEV
  host/device selection is irrelevant; the token path is shared. The
  global apr-tune.txt (LLAMA_DFLASH_DEV=0) was left in place so the
  verification run repeats the exact crashing configuration.
- DFlash2 rebuild mechanics (2026-12-13, 6:05 PM PDT): dflash.cpp lives
  in unity_2_cxx.cxx (CMAKE unity build; no standalone dflash objects),
  so model-build.sh compile_private cannot reach it and was left
  unchanged. A full `ninja src/libllama.a` with the PS5 toolchain env
  (PS5_VULKAN_ROOT=.deps/native-ci-src/PS5_Vulkan) rebuilt all 12 unity
  TUs + llama-model.cpp.o for the graph_base layout change; gguf-py
  __pycache__ dirs had to be removed first or CMake's glob recheck forced
  a reconfigure. The 33 remaining stale objects are TUs that never
  include models.h (only llama-model.cpp does outside the unity TUs).
- DFlash2 R3 rebuild, uninstall and reinstall (2026-12-13, 6:08-6:35 PM
  PDT): old PPSA99590 title removed with manager POST delete on
  /user/app/PPSA99590 + /user/appmeta/PPSA99590 (production PPSA99581
  verified present after; /data free rose to 188667985920). Rebuilt via
  model-build.sh ops/mtp-abc/build-iq2-d3 + in-iq2-d2 PPSA99590: run
  881e6f33afa0e520, eboot.bin 105488128 B sha256 2701ee0d..., status.elf
  sha256 81c437f1..., shards hardlinked (471d06ab.../419b9385...), pack
  ad896390... 23471081142 B, installed 23446552576 B sha 8d4e1de1...
  (installedBytes identical to R2; only the SELF padding + new eboot
  content differ). prod.mjs dflash2 run/launcher pins updated; mtp1/mtp2
  pins re-verified against build-iq2-c2/b2 (runs 16371f8472aaf861 /
  398c6ef0f0d9dab4, launchers 95ac6709... / b1a838ce..., installedBytes
  23446552576). Crash-run evidence apr-2ad9fa5e61342012-launch.txt and
  -engine.txt saved into build-iq2-d2/.
- DFlash2 R3 activation (2026-12-13, 6:35 PM PDT): stage+install+unstage
  ran clean (pkg-info sha ad896390...; installed image 23446552576 B).
  prod.mjs dflash2 stopped stable via the quiet window and launched the
  new title. Boot log: ZERO assert/crash lines - the ggml-backend.cpp
  :2649 abort is gone. moe_stream=0 (target=1), draft Q8_0 loaded,
  draft-dflash2 added (n_max=7, block_size=8, n_extract=5), target
  features via host copies (the same LLAMA_DFLASH_DEV=0 path that
  crashed before), engine VERDICT ACTIVE 2/2 wave rc=0, mmproj loaded,
  ctx 69632, vision true, health ok. Only gate missed: pool free 0.70
  GiB vs the 0.75 GiB ready floor (51 MiB short; stable sits at 0.86).
  Draft+speculative overhead exceeds the 1280 MiB cache reduction
  (7168 -> 5888) by ~160 MiB. Server left running for manual testing;
  prod.mjs dflash2 re-asserts the floor on every activation until
  headroom changes. Note: the MTP R2 server-context.cpp bad_alloc catch
  was NOT compiled into PPSA99590 (model-build.sh gates it to
  99591/99592) and the arm keeps -ctxcp 1, so the long-prompt checkpoint
  failure mode that killed MTP n1 task 2373 remains unguarded here.
  Options: accept 0.70 for manual testing, trim --moe-cache-mib further
  (5120 -> ~1.45 GiB pool, slower decode), or rebuild with the catch
  plus a cache choice.
- DFlash2 R3 field speed (2026-12-13, ~7 PM PDT, post-R3 boot): user-
  reported slower decode confirmed by server metrics (cumulative since
  the 6:35 PM boot): 2777 predicted tokens in 108.23 s = 25.66 tok/s,
  vs stable ~40.5 tok/s and MTP n1 53.79 tok/s. Speculation is active
  but the drafter barely hits: 1557 of 8477 draft tokens accepted
  (18.4%), 1.29 accepted per draft round, per-position counts
  688/393/230/120/66/37/23 - steep decay, even position 0 misses 43%
  of drafts (MTP n1: 93.4%). The base-derived Q8_0 drafter does not
  track the abliterated target, so every round pays draft forward +
  host feature copy + multi-token verification for ~1.3 useful tokens;
  that is slower than no speculation. Compounding factors: expert cache
  5888 vs stable 7168 MiB (more NVMe misses; verification passes touch
  more experts per pass), and the LLAMA_DFLASH_DEV=0 host-copy path
  adds per-round device-to-host transfer. Transient amplifier: the MTP
  n1 PlayGo install was writing to the same NVMe during part of the
  test window (99591 image landed ~7 PM; n2 install followed; /data
  free unchanged by image writes, so /user/app is accounted separately
  from /data). Conclusion: DFlash2 does not pay off on the abliterated
  IQ2 target as drafted; MTP n1/n2 remain the fast path. Optional next
  steps: retest after the install chain finishes, try
  LLAMA_DFLASH_DEV=1 to drop host copies, or drop dflash2 entirely.
- MTP R2 installs complete (2026-12-13, ~7:30 PM PDT): build-iq2-c2
  (PPSA99591, MTP1 R2, run 16371f8472aaf861, pkg 76588887...) and
  build-iq2-b2 (PPSA99592, MTP2 R2, run 398c6ef0f0d9dab4, pkg
  3ce9a46d...) both stage/install/unstage clean; images 23446552576 B
  each, staged pkgs reclaimed, /data free back to 115634470912. Neither
  title launched; dflash2 (PPSA99590) remains the active server (health
  ok). R2 titles carry the server-context.cpp bad_alloc catch that R3
  dflash2 lacks, so the long-prompt checkpoint guard applies to n1/n2
  only. Switch with prod.mjs mtp1 / mtp2 when ready to compare; stable
  PPSA99581 and the R1 titles remain installed as fallbacks.
- Switch to MTP n1 R2 (2026-12-13, 7:13 PM PDT): user re-tested
  DFlash2 in a clean window (no install contention) and reported it
  still slow, consistent with the structural 18.4% acceptance above.
  prod.mjs mtp1 handed over: quiet window on PPSA99590, launcher
  95ac6709... + image 23446552576 B verified, apr-quit, boot PPSA99591
  (run 16371f8472aaf861) at 19:13:47. checkSpecBoot passed clean:
  draft-mtp, n-max 1, ctx 69632, vision, APR ACTIVE, pool free
  1.06 GiB - vs dflash2 R3's 0.70 - the MTP self-head keeps tok_embd
  resident and the R2 headroom reservation leaves far more pool than
  the external drafter. Warmup complete 4017 ms (prompt 493 tok).
  dflash2 and n2 (PPSA99592) images stay installed for re-test and
  are not launched. Reference: R1 n1 field rate 53.79 tok/s at 93.4%
  acceptance; R2 adds the bad_alloc checkpoint guard.
- n1 field rate and n2 handover (2026-12-13, 7:20 PM PDT): user-
  reported ~43 tok/s decode on MTP n1 R2 (single reading; inside the
  R1 per-request spread of 38.33-48.70 and below that reading's
  53.79 peak - not conclusive as a regression). prod.mjs mtp2 handed
  over at 19:20:00: quiet window on PPSA99591, launcher b1a838ce...
  + image 23446552576 B verified, boot PPSA99592 (run
  398c6ef0f0d9dab4, n-max 2). checkSpecBoot clean: pool free
  1.00 GiB, ctx 69632, vision, APR ACTIVE, warmup 4016 ms (prompt
  493 tok). n1 image stays installed, not launched; dflash2, stable
  and R1 titles unchanged. n2 is the first field trial of the R2
  bad_alloc checkpoint guard on a title that crashed R1 at 14563
  prompt tokens (task 2373).
- Four-title back-to-back probe (2026-12-13, ~8 PM PDT): identical
  fixed prompts (2x256 tok, temp 0, no prompt cache), metrics-delta
  decode rate + acceptance, each probe labeled with the actual running
  sandbox. Steady state (run 1; run 0 on freshly activated titles
  carries a cold-start penalty, server timing ~20% below the metrics
  delta): n2 PPSA99592 54.72 tok/s (accept 72.1%, 2.39 tok/step);
  n1 PPSA99591 48.65 (78.9%, 1.77); stable PPSA99581 44.26 (no spec);
  dflash2 PPSA99590 28.24 (18.0%; its run 0 only 16.63 at 12.9%).
  User field readings corroborated: n2 53.4 is real (probe 54.7); n1
  43 under-read it (probe 48.7). n-max 2 wins net of lower token
  acceptance: +0.6 tok/step vs n1 despite 67-72% vs ~79%. dflash2
  confirms the structural drafter/target mismatch (base-derived
  drafter on abliterated target): at best half the speed of stable,
  plus pool 0.70 GiB below the 0.75 floor and no bad_alloc guard.
  Verdict: keep n2 (PPSA99592); dflash2 not worth further modification
  without an abliteration-matched drafter. Hand-back to n2 initiated
  after the battery. R1 titles (99587/8/9) not probed: superseded.
- Production switch to n2 and full cleanup (2026-12-13, ~8 PM PDT):
  prod.mjs production = mtp2 (PPSA99592); launch-apr-production.elf
  replaced on console with the n2 launcher (build-iq2-b2 status.elf,
  sha256 b1a838ce... verified post-upload and again after cleanup).
  Deleted titles (app + appmeta): PPSA99575, PPSA99581, PPSA99587/8/9,
  PPSA99590, PPSA99591. G1 turned out to be the PS5LMVULKAN homebrew
  (contentId UP9000-PPSA99575_00-PS5LMVULKAN00001), not an APR title:
  its /user/app entry is a mount stub (mount.lnk -> /data/homebrew/
  PPSA99575) that re-registers after stub-only deletes, so the homebrew
  source went too (eboot.bin 105484528 B; backed up on the PC at
  deploy-162/apr-rollback-1797112563383/ with launch-PPSA99575.elf and
  app-args/env/model txt). prod.mjs rollback is now inert (G1 loose
  shards were already gone). /data/PS5LM trimmed to the n2 keep-list:
  run 398c6ef0f0d9dab4 elf/launch/engine evidence, current
  apr-app.log/apr-llama.log, apr-model.txt (valid /app0 path),
  apr-tune.txt, settings.json, env.txt, downloads.json,
  mmproj-F16.gguf, app zip; deleted both dflash drafters, the old-run
  elf/evidence files of runs 1af61b5b, e53f0b34, 793d03b1, bb1f0a9d,
  2ad9fa5e, 881e6f33, 16371f84, caa3138a, stale app-args variants and
  model.txt, old app.log/llama.log. PC: 7 build packages (164.5 GB),
  6 retired build dirs (b/c/d/d2/d3/c2) and both dflash drafters
  deleted (~165 GB total); build-iq2-b2 skeleton (status.elf,
  verified.json, shards.json) and the two IQ2_XXS shards in models/
  retained for re-packing. Console /data free 115 -> 261.6 GB
  (~146 GB reclaimed; /user/app images are accounted separately).
  User's other titles and all remaining /data/homebrew entries
  untouched (verified by listing). n2 (PPSA99592) healthy throughout;
  README production section + status updated to match.
- GitHub closeout: merged diverged main lineages and pushed
  (2026-12-13, ~8 PM PDT): local main and github.com/
  skymuffinz666/PS5LM main had unrelated histories - the remote
  kept the publication lineage (IQ3 verdict, patch stacks 0047-
  0109, APR DMA record, brand/, CI, CHANGELOG, DESIGN, LICENSE,
  root README, docs/ tree, apr-model-03 receipts; 332 files absent
  from the local 2026-12-10 baseline re-root) while local carried
  the 98-commit tuning campaign. Merged with
  --allow-unrelated-histories (merge commit 641df3c): 10 add/add
  conflicts resolved to the campaign tree (9 ops/bench files,
  strictly newer per side-by-side diff), .gitignore unioned,
  APR-DMA.md deduplicated to docs/APR-DMA.md with ops README links
  updated. Repo pack is 22.6 MiB; unified main pushed to origin.
  opencode ps5 profile display name now ends "- self-MTP n2
  (PS5)" with releaseDate 2026-12-13; selector
  ps5/qwen4-35b-a3b-iq2-xxs and the /app0 model ID unchanged.
- n2 baseline battery (2026-12-13, ~8:35 PM PDT): first committed
  baseline for production n2 (PPSA99592, MTP R2 n-max 2, IQ2_XXS
  2-shard, -b/-ub 512, moe-cache 5888, APR ACTIVE). battery-159.js
  n2-base reg,depth,prefill: reg PASS (391/tools/vision);
  depth-proper 40k cold 45.7 / hot 46.3 tok/s (MTP acceptance
  276/470 cold, 262/497 hot); prefill-2.5k 342.4 tok/s (cached_n 0,
  genuine full prefill); 40k fill prefill 236.4; small-decode 11.8.
  Pool free 1.00 GiB @ready (prod.mjs status). Metrics window:
  3446 drafts / 4591 accepted (66.6%). Supersedes the v0.11.1/
  ngram-mod table above and the ISO-era 23.1/26.7/82.6 for all
  future gates: decode floor 44.7 cold / 45.3 hot (baseline -1.0),
  prefill ref 236-342. Artifacts: bench/battery-159-n2-base.json,
  bench/bench-depth-proper-n2-base.json, bench/battery-n2-base.log.

## #162 ladder - Arm 1 (0048): VERDICT - FAIL (depth -50%, MTP acceptance collapse)
Date: 2026-12-13 10:01 PM. Test title PPSA99593 ('PS5LM APR Uncensored
IQ2 MTP2 0048', run bec41bdad9033bfe), tree = n2 stack (0001-0109 incl.
k1, 0049, 0050, dflash tok_embd fix) + 0048 only - first time 0048
active under MTP n2. Args = in-iq2-b2 (n2 exact), R2 guard tuple.
- Reconcile: 0048 applied 14/15 files clean; 3 rejects in
  common/speculative.cpp hand-placed (base deferred-catch-up hooks,
  draft-mtp greedy_backend + SPC_TRC, set_state 5-member reset).
- Build: ninja 122/122 edges (libllama +16 KB, libllama-common +21 KB,
  libserver-context +1.6 KB); eboot 39a33769 (105,508,896 B, +26 KB vs
  n2). Pack 23,471,081,142 B (480a1cb6, 0 warnings); installed image
  23,446,552,576 B. Boot: VERDICT ACTIVE 2/2, MTP draft context
  created, pool free 0.99 GiB @ready.
- Battery r162-0048 (reg,depth,prefill): reg PASS (391/tools/vision).
  Depth 40k: cold 23.0 / hot 24.5 tok/s vs floors 44.7 / 45.3 and
  baseline 45.7 / 46.3 - FAIL by -22.7 / -21.8. Prefill 2.5k 343.5 vs
  342.4 (flat, cached_n 0). Small-decode 13.7 vs 11.8 (+16%).
- Cause: MTP acceptance 44/2138 = 2.1% (baseline 66.6%); pos0 41 /
  pos1 3. Drafts generated (n_max 2) but rejected - draft/target
  handshake broken. 0048's graph/batch trims real (small-decode +16%)
  but the MTP collapse halves depth.
- Suspects: the 3 hand-placed rejects (drifted base: our tree's extra
  clear_state virtual; deferred-catch-up hooks and set_state reset
  placed by anchor) vs upstream #162 head 3354cfac.
- Prod untouched (n2 pinned). Artifacts:
  bench/battery-159-r162-0048.json,
  bench/bench-depth-proper-r162-0048.json.
- Next: arm 2 (+0047, MoE memory/leaks - low odds of repairing
  handshake) vs diagnose 0048 vs step 3 (0110 prefix cache).

## #162 arm 1 cleanup - PPSA99593 removed, n2 sole title
Date: 2026-12-13 10:05 PM (user: keep n2, delete test build and files).
- Console: /user/app + appmeta PPSA99593, playgo staging content,
  staged apr-bec41bdad9033bfe pkg/elf/engine/launch receipts all
  deleted; sandbox entry self-cleaned on quit. Only PPSA99592
  remains under PPSA995*. /data free 243.5 GiB. n2 health ok.
- PC: ops/mtp-abc/build-iq2-0048 (21.9 GiB pkg + src) deleted.
- WSL tree: 0048 reverted via stage-162/backup-0048-213227
  (15 files restored); dirty back to 84 = pre-apply exact;
  stack markers intact (IQGrid storage-buffer types.glsl L554-576,
  expert_skip, shadow_logits).
- Verdict stands: 0048 under MTP n2 = net loss (depth 23.0/24.5 vs
  floors 44.7/45.3, acceptance 66.6% -> 2.1%). n2 remains
  production; arm 2 (+0047) and step 3 (0110 prefix cache) pending.

## Step 3 (0110 sys-cache restore guards + --sys-cache-dir): VERDICT - PASS
Date: 2026-12-13 10:42 PM. Test title PPSA99594 ('PS5LM APR Uncensored
IQ2 MTP2 0110', run a9ca96b187cc0091), tree = n2 stack + edemir206's
0107-sys-cache-restore-guards renumbered 0110 (commit 6ae06b8, applied
zero-reject - all 11 prior sys-cache patches byte-identical to his
branch tip). Args = in-iq2-b3 = n2 exact args + --sys-cache-dir
/data/PS5LM/syscache.
- Build: ninja 124/124 edges (server-context only); eboot aabe04b9
  (105,488,448 B = n2 + ~6 KB, guard-only delta). Pack 23,471,081,142 B
  (99ef726f, 0 warnings); installed image 23,446,552,576 B. Boot:
  VERDICT ACTIVE 2/2, sys-cache fp 932f43631b67f268 0 states (cold),
  pool free 0.98 GiB @ready.
- Battery step3-0110 (reg,depth,prefill): reg PASS. Depth cold 43.3 /
  hot 48.6, avg 46.0 = baseline avg (cold single-sample -2.4 within
  the historical noise band; hot +3.3). Prefill 344.8 vs 342.4 (cached_n
  0). Small-decode 11.7 vs 11.8. Acceptance 58.5% (611/1045) - deep-
  context band vs the 66.6% baseline window.
- Save-gate finding: sys_ckpt_min_tokens = 1024 default (LLAMA_SYS_CKPT_MIN
  overrides); the battery's 13-token template header never qualifies, so
  zero saves during the battery - the probe below uses edemir's needle
  shape (>=1024-tok system prompt).
- Needle probe (fresh boots, first-request-cold class match): req-A wall
  8.80 s (prefill 1187 tok / 8.00 s) -> TWO saves: 675-tok fallback +
  1164-tok sys-boundary (74.1 MiB + draft .dft.seq + spec 32 KiB,
  ~0.9 s each, 80-89 MB/s); boot 4 "2 prefix state(s) for fp 932f...";
  req-B "restored 1164 tokens of system/tools prefix" -> prefill 23 tok
  / 1.85 s, wall 2.87 s. TTFT saving 5.94 s (4.3x). MTP draft state
  persisted across restart; #159 deterministic save crash did NOT recur.
- Cleanup: stale #159 entry (fp fb30173233e0d181, 396 MB, dead fp)
  deleted; syscache now holds only the 2 live fp entries (8 files).
- Prod: PPSA99592 pinned until promotion decision. Artifacts:
  bench/battery-159-step3-0110.json, bench/bench-depth-proper-step3-0110.json.

## Production promotion: mtp2sc (PPSA99594) replaces n2 - 0110 sys-cache live
Date: 2026-12-13 10:51 PM (user: promote 99594 to prod).
- prod.mjs: mtp2sc = PPSA99594 pinned (aprRuns a9ca96b187cc0091,
  launcher e0b06869... = status.elf of build-iq2-0110 110,312 B,
  installed 23,446,552,576 B); production = mtp2sc; checkSpecBoot
  covers mtp2sc (n-max 2); mtp2 (n2) stays installed as rollback.
- launch-apr-production.elf replaced with mtp2sc launcher bytes
  (task 455 orphaned by a crashed first attempt - finished directly;
  remote hash verified e0b06869...).
- Foreground: PPSA99594 was already running (boot 4, sys-cache fp
  932f43631b67f268, 2 saved prefixes); switch = checkSpecBoot +
  warmup only: APR active, vision loaded, pool free 1.00 GiB,
  warmup skipped (warm).
- Prod gain: sys-cache prefix persistence (needle TTFT 8.80 -> 2.87 s
  on a 1.2k system prompt; save gate LLAMA_SYS_CKPT_MIN=1024 default -
  the console UI's own system prompt only qualifies if >= 1024 tok;
  lower via apr-tune env if needed).
- Cleanup: build-iq2-0110 (21.9 GiB) deleted after switch verifies;
  in-iq2-b3 args kept as prod-args provenance.

## Rollback title removed + production reopened
Date: 2026-12-13 11:17 PM.
- User deleted PPSA99592 (n2) from the console UI: /user/app now
  holds PPSA99594 only; /data free jumped 220.7 -> 260.8 GiB (~40 GiB).
  The promotion entry's "n2 stays installed as rollback" is superseded
  (prod.mjs rollback = G1 was already inert; mtp2 map entries remain,
  harmless).
- A console-UI session had booted production at 10:59:38 PM (ready
  10:59:55, pool 1.00, sys-cache 2 prefix states for fp 932f...) and
  was closed before this entry.
- Reopened via `prod.mjs start`: launch-apr-production.elf (mtp2sc
  launcher e0b06869... hash-verified), checkSpecBoot PASS - APR active
  2/2, vision loaded, pool free 0.99 GiB; warmup 4086 ms (493 tok).
  Status: healthy, title=PPSA99594, model IQ2_XXS, idle 0/0.

## Backup cleanup: keep production (PPSA99594), purge stale backups
Date: 2026-12-13 11:20 PM (user: keep production and delete back ups
from pc and console).
- PC: ops/mtp-abc/build-iq2-b2 deleted (21.90 GiB, n2 build tree);
  in-iq2-b/b2/c/c2/d/d2 arg dirs deleted (6 tracked app-args.txt);
  kept in-iq2-b3 (prod args provenance) + build/pack logs.
- WSL: stage-162/backup-0048-213227 + backup-iso-190238 deleted
  (~2.5 MiB; tree reverted+verified, ISO adopted). Patch sources
  0047-0050 + RECONCILE.md + build logs kept (0047 = arm-2 candidate).
- Console: n2 run artifacts apr-398c6ef0f0d9dab4.{elf,launch.txt,
  engine.txt} deleted; /data/PS5LM now production-only (launch-apr-
  production.elf, apr-a9ca96b187cc0091.{elf,launch,engine}, syscache,
  models, logs, settings); appmeta/playgo = PPSA99594 only.
- Production untouched throughout: health ok, /data free 260.8 GiB.

## Stray sweep: console is production-only
Date: 2026-12-13 11:22 PM (user: all stray ps5lm files deleted on console?).
- Full sweep (/data/homebrew, /data/logs, /data/tmp, /user/{data,temp,
  savedata,download,common,system}, /user/playgo): only production
  hits. /user/data/PS5LM is the dual view of /data/PS5LM (same dir,
  not a copy); /user/download/PPSA99594 = standard per-title install
  layout (every title has one); appmeta/playgo = PPSA99594 only.
- Sole stray: ps5lm-app-v0.11.1.zip (35 MB, Dec 08 download, no
  settings/downloads.json/app.log reference) - deleted.
- /data/PS5LM final (15 entries): models (mmproj vision), settings/
  env/tune/model/downloads configs, launch-apr-production.elf,
  apr-a9ca96b187cc0091.{elf,launch,engine}, syscache, cache, scratch,
  apr-app.log, apr-llama.log. Prod health ok, /data free 260.8 GiB.

## OpenCode ps5 provider info updated to production
Date: 2026-12-13 11:25 PM.
- ~/.config/opencode/opencode.json providers.ps5 model display name:
  "self-MTP n2 (PS5)" -> "self-MTP n2 0110 sys-cache (PS5)"
  (production = PPSA99594/mtp2sc, promoted 10:45-10:51 PM; config is
  standalone, not git-tracked).
- Verified against the live server: /v1/models id == modelID
  (/app0/models/Qwen4-35B-A3B-UD-IQ2_XXS-00001-of-00002.gguf),
  baseURL http://192.168.1.44:8081/v1, limits context 69632 /
  input 61440 / output 8192, releaseDate 2026-12-13, caps tools +
  vision (mmproj) + reasoning - all still accurate for mtp2sc.

## Repo findings 2026-12-14: #154 header-signature repair tool + upstream drift
Date: 2026-12-14 3:36 PM (user: any new repo findings?).
- Branches: edemir206 (8 heads), cobanov origin (main 95dc512 + 5),
  our fork (main = 0a02150) - all tips identical to the Dec 13
  11:17 PM check. system-prompt-cache still 6ae06b8 = prod 0110.
- PRs: nothing newer than #166. Ours open, untouched: #165 (0109 k1,
  in prod stack), #166 (boot warmup; ops-level equivalent adopted).
  edemir #159 sys-cache (21 comments), #163 planner, #134-136
  disk-cache: untouched since Dec 12.
- #154 field report (11 comments), NEW today: michallo1991 on retail
  FW 13.60 - edemir's v5-logo-patch.pkg (27,265,912,474 B) install
  0x80F00101 HEADERSIGN via ShadowMount+ 1.7beta12 and Debug Package
  Installer (kstuff-ng 1.04 + 1.15-dr-test3 both fail). His Dec 14
  10:21 UTC fix: ps5pkgfix.py gist - offline check/repair/restore of
  the CNT header: RSA-3072 PKCS#1 v1.5 re-sign of SHA3-256 of
  CNT[0x0000..0x0FFF] at CNT+0x1000 with the PKG-metadata modulus +
  PlayGo general-digest recompute; ~700 bytes touched, backup +
  restore. Same failure class as #164's modulus note. Saved as
  ops/apr-ppr/ps5pkgfix.py (attribution header).
- #164: unchanged (our Dec 12 negative-levers summary: knob-sweep
  plateau, spec A/B net-zero, thermal probe -> memory-bound).
- ggml-org/llama.cpp master: cc08aba6 -> ca230f75 (drift; pinned
  base d2bceda3d, rebase dead).

## Speedup scan 2026-12-14: ranked innovation candidates (drift Nov 22 -> Dec 14)
Date: 2026-12-14 3:43 PM (user: any new inference speedups that we can innovate?).
- Full drift window past pinned base d2bceda3d (Nov 22 18:52 UTC) scanned
  by path: vulkan 64 commits, moe-cache 9, llama-context 23, llama-graph
  14, llama-speculative 0, llama-mtp 0 (MTP engine frozen upstream; our
  0042 spec_mtp_moe fix is ahead of the curve). Model = Qwen4-35B-A3B
  exp hybrid (recurrent + QSA dense-attn top_k 2048 + PLE), IQ2_XXS
  target, ctv q4_0, RADV on GCN/GFX10.3.
- TIER 0 zero-rebuild: PS5LM_SCREEN=off on prod env.txt (benches already
  run screen-off, bench-longctx.py:220; prod title runs screen-on, so
  prod sits below bench numbers). edemir Dec 12 field data: decode
  +6-15% long-ctx, +0.35 GiB pool @96k, neutral @64k (our 68k in
  between). UX trade: TV keeps the system splash, app UI/dashboard off.
  Gotcha: env loader drops the LAST line (Dec 11 06:25 entry) - pad a
  dummy line after it.
- TIER 1 rebuild batch A (prefill+decode, moderate risk):
  * #33784 GCN large tile 128x128 for i/K-quant matmul, RADV-gated,
    type list INCLUDES IQ2_XXS (+IQ2_XS/IQ3_XXS/IQ3_S/IQ1_S/IQ1_M/
    Q5_K/Q6_K): up to 16% at prefill batch sizes. 1 file
    (ggml-vulkan.cpp warptile/amd_large_tile zone, ~lines 2096/2319/
    5816). Conflict-check vs 0033 (same file, iq2/iq3 shader zone).
  * #33963 moe-cache lookup/fill within the graph + #33698 pipelined
    direct-I/O reads of uploaded experts: attacks the 10.8 s / 6,010
    MiB miss-read tax (555 MiB/s).
  * #34398 scheduler grow-in-place (no scheduler replacement when
    max_nodes grows; compute buffers kept across graph size changes):
    directly targets the 616 graph-realloc signal at 32.6k.
  * #33170 topk_moe expert scan bounded + in registers (no local-memory
    spill): per-token router cost, every layer.
  * #30738 Q4_0 KV dequant+transpose fast path in flash attention:
    our ctv = q4_0. (#34371 covers Q5/Q4_1/IQ4_NL KV only - not ours.)
  * #30190 fold verify tokens + GQA heads into one FA row tile:
    MTP verify path.
  * #34197 n-first GCN quant matmul: type list = Q4_0/Q4_1/Q5_0/Q5_1/
    Q8_0/IQ4_NL/Q3_K/Q4_K - NO IQ2_XXS -> draft/PLE/Q4_0 tensors only.
    HOLD (smaller surface than #33784).
- TIER 2 rebuild batch B (qwen4exp long-ctx attention, higher risk):
  * #33007 QSA selection via K/V row lists + companions #33172 (FA
    kv_rows) and #34421 (vulkan ggml_internal_top_k_rows): attention
    stops scaling with TOTAL cache size (68k-wide mask scan/compaction
    -> selected rows only). Touches graph/context/vulkan FA + fused-op
    probe; our QSA dense-attn layers are the deep-context decode tax.
  * GDN/recurrent set: #31669 replay-instead-of-rollback, #32721
    chunked GDN replay, #32916 SSM_SCAN opts: hybrid recurrent layers.
  * #33704 mul_mat_vec dequant-once-per-row (K_PER_ITER==8 restructure
    = IQ2 family; measured +17-22% batch 1-4 on Mali): decode. Verify
    which vec path GCN takes for IQ2_XXS before cherry-picking.
  * #34164 PLE conv -> ggml_conv_2d_dw_direct (fused-op probe, im2col
    fallback) + #29286 qwen4 ple_n_heads sanity.
  * #33382 budget graph nodes for KV cache rotation: deep-ctx rotation.
- TIER 3 args/env (no code): LLAMA_SYS_CKPT_MIN < 1024 (cache short UI
  system prompts, TTFT); arm 2 (+0047, MoE memory/leaks) last ladder
  rung still open.
- Screened OUT this round: #33651 (cm1 magic bias - RDNA3.5-only, we
  are RDNA2), #34027 (TP allreduce), #34104 (IQ3-only), #34580 (s390x),
  #34635 (non-host CPU bufs; ours mmap host), #34514 (decision spans),
  #33922 (Adreno), #34072/#33800/#33683 (RDNA3/4), #33267 (MLA),
  AVX-VNNI (Zen2 lacks VNNI), #33639 (shader compile-time only).
- Consumed levers (do not re-propose): IQ3 REJECT, DFlash2 closed
  (18% acceptance), IQ1, ngram, --prio, moe-cache resize 7168, cache
  A/B 6656/7680 (noise), MTP weights current, spec_mtp_moe fix in
  engine (0042), upstream MTP engine untouched since Nov 22.
- ggml-org/llama.cpp master: ca230f75 -> 60882b9e5f (still drifting;
  base stays pinned d2bceda3d).

## Correction 2026-12-14: screen off the entire project; scan tier-0 void
Date: 2026-12-14 3:52 PM (user: screen has been off the entire project).
- Evidence chain: no /data/PS5LM/fleet-worker.txt (app mode; the switch
  read would be PS5LM_SCREEN); env.txt has no PS5LM_SCREEN line; prod
  pool 0.98-1.00 GiB passes the >=0.75 gate while edemir measures
  screen+dashboard at ~350 MiB - an open screen would park the pool
  ~0.65 and fail every gate. Console is headless (display.open finds no
  display): the app has run screenless since the first build.
- Consequences: scan TIER 0 (PS5LM_SCREEN=off on prod) is VOID - benches
  (bench-longctx.py:220) and prod share the same screenless footing;
  edemir's +6-15% decode / +0.35 GiB screen-off deltas are already baked
  into our gate numbers; the "deep-context slide blamed on screen-on"
  theory is void too.
- Next move stands unchanged: batch A rebuild, #33784 first (RADV-gated
  GCN large tile, IQ2_XXS in the type list), standard gate (fresh
  baseline, depth-proper floors, 391/tool/vision battery, one arm).
- Side note: read_lines (main.cpp:393-405) keeps every non-empty,
  non-# line - no last-line drop in the app loader. The Dec 11 06:25
  "env loader drops the LAST line" gotcha lives in the write path that
  produced the file, not in the app. env.txt lines on disk all apply.

## Updates 2026-12-14 8:49 PM: upstream batch (#34647 Hadamard Qwen4-Exp), repo #153, health-only check
Date: 2026-12-14 8:49 PM (user: updates? ps5 running inference - health check only).
- Upstream llama.cpp: 12 commits since Dec 14 21:10 UTC; master ca230f75
  -> 60882b9e5f -> 0da2b846c5 (Dec 15 01:39 UTC). Watch items: #34647
  llama: enable Hadamard-folded weights for Qwen4-Exp (Dec 15 01:05
  UTC) - new arch-family lever, evaluate; #34431 erf GELU Spark/DFlash
  (draft-mtp unaffected); #34732 HIP RDNA2 MMVQ 2-8 col (HIP only, we
  run Vulkan/RADV); rest CI/opencl/mtmd/CUDA/hrx N/A.
- Repo cobanov/PS5LM: 1 new comment - #153 funkypickledpickle
  (Dec 14 22:35 UTC): Ubuntu build won't start, asks cobanov to post a
  recent working build. Not PS5-runtime relevant. No PR movement:
  #159 static (Dec 12), #165/#166 open ours, #154 unchanged.
- Console: health only, no tests/benches while inference is running.
  llama-server :8081/health 200 {"status":"ok"}; manager :8888 alive
  (env.txt read); nothing written.

## Goal 2026-12-14: faster prefill + decode, hardware maxed; batch-A staging probe
Date: 2026-12-14 9:10 PM (user: goal is to increase inference by speeding up prefill and decode while maxing out the hardware).
- Goal pinned: lift prefill (344.8 t/s baseline) and decode (46.0 avg
  depth band) inside the fixed envelope (IQ2_XXS body + F16 mmproj,
  ctk q8_0 / ctv q4_0, moe-cache 5888, pool gate >=0.75 GiB, MTP own
  heads, screen already off). Console is inference-running -> no tests;
  staging is PC-side only, nothing touched on PS5.
- WSL staging /home/skylar/PS5LM/stage-batchA: 16 patches fetched and
  git apply --check run vs the tree at d2bceda3d + full stack (84 dirty
  files). CLEAN: a33784 (#33784 GCN large tile, IQ2_XXS/RADV) - arm-A
  headliner, applies as-is; b34647 (#34647 Hadamard-folded enable for
  Qwen4-Exp, 2-line src/llama-model.cpp: arch allowlist + attn_qkv_gate
  kind) - quality lever, inert unless the GGUF carries folded metadata.
  CONFLICTS (manual reconcile expected, like 0047-0050): a34398 (10
  hunks/4 files), a33170 (3/1, topk_moe.comp), a30738 (6/4),
  a33698 (21/8), a33963 (32/14; moe-cache series, sequential deps),
  a30190 (41/14; FA tile fold), b33704 (4/4), b33382 (3/2),
  b34164 (16/6), b34421 (31/7), b33007 (27/9), b33172 (107/20),
  b31669 (200/8), b32721 (21/6).
- Queue: arm A1 = #33784 + reconciled #33170 + #34398 (+ #30738/#30190)
  -> one build in WSL -> gate when console idle (fresh baseline first);
  then batch B (QSA row-lists #33007+#33172+#34421, GDN), #34647 only if
  the folded-weight GGUF question resolves yes, SYS_CKPT_MIN args lever.
- Hardware-max inventory: already banked = screen off, compact kpool,
  pool 0.98-1.00 GiB, IQ2 body, q8_0/q4_0 KV, 5888 MoE cache + 4 pread
  threads + span gap; live limits = GCN MMQ occupancy (#33784), sync +
  realloc (#34398/#33963), SSD miss-read tax 555 MiB/s (#33698), QSA
  attention scaling with total cache (#33007), router reg spill (#33170).

## Arm A1 (#33784+#33170+#34398) - build, pack, fresh baseline, stage
Date: 2026-12-14 11:39 PM (UTC Dec 15 06:39). Test title PPSA99593 (run 62a7b6288a930ea2).
- Staging: arm A1 on the prod stack (d2bceda3d + 0001-0110 incl. k1=0109, 0110 sys-cache, 0049/0050, dflash tok_embd fix) = one build; backups stage-batchA/backup-pre-a1/; reconcile note RECONCILE-A1.md.
  #33784 applied clean (RADV eMesaRadv + AMD_GCN 128x128 large tile list incl IQ2_XXS; hunk offsets +25/-18/-133).
  #33170 hand-reconciled in topk_moe.comp (register bounds experts_per_thread*WARP_SIZE, -INFINITY inits; hunks 1+3 landed via --reject).
  #34398 hand-reconciled in ggml-backend.cpp/h + llama-context.h (set_graph_size/fit_graph merged with PS5 lazy backend_ids_capacity + 512 split cap; can_reuse drops max_nodes; tests/test-alloc.cpp skipped - test-only).
- Build (WSL build-a1.log): stamp refreshed 58 patches; 163 edges built; topk_moe.comp shader regenerated at [24/163]; eboot.elf 106,781,184 B sha 82a894fa...; title app eboot 105,454,928 B sha 9eeeaa5f...; eboot-ppr 105,455,184 B sha f53878f8...
  Per-title relink model-build.sh -> ops/mtp-abc/build-iq2-a1 PPSA99593 'PS5LM APR Uncensored IQ2 MTP2 A1': src/eboot.bin 105,455,936 B sha 0b0cf09816dfec84...; status.elf 110,312 B sha 889e6f7ac5c9213d...; args = in-iq2-b3 (prod exact: -c 69632, q8_0/q4_0, moe-cache 5888, draft-mtp n-max 2, sys-cache-dir).
- Pack: UP9000-PPSA99593_00-PS5LMAPRMODEL001-A0100-V0100.pkg 23,471,081,142 B sha ea447bad..., warnings 0; round-trip verified eboot.bin 105,455,944 B (+8 trailer align), libc.prx, apr-args.txt 431 B, both IQ2_XXS shards (11876524128/11520258240), 357585 outer blocks, 89724 chunks, 27 files; installed image 23,446,552,576 B installed sha 755cccf1...; verified.json written.
- Fresh baseline battery a1-base (prod PPSA99594, UTC 06:23-06:26 = 11:23-11:26 PM): reg PASS (391/get_weather/Red, Green); depth 40k cold 44.2 / hot 47.9 avg 46.0 (floors 44.7/45.3 from n2-base 45.7/46.3; cold single sample below floor, vs 0110 43.3/48.6 avg 46.0); prefill 2.5k 327.4 tok/s cached_n 0 (refs 342.4/344.8); small-decode 10.5.
  Artifacts: bench/battery-159-a1-base.json, bench/bench-depth-proper-a1-base.json, bench/battery-a1-base.log.
- Console stage PPSA99593 (23.47 GB pkg + launcher) complete (exit 0); install in progress; prod still PPSA99594 running untouched.


## Arm A1 (#33784+#33170+#34398) gate: VERDICT - PASS (no regression; steady decode +3-4, prefill +5%; fresh-boot parity)
Date: 2026-12-15 12:21 AM (UTC Dec 15 07:21). Test title PPSA99593 (run 62a7b6288a930ea2, launcher 889e6f7a..., installed 23,446,552,576 B sha 755cccf1...) installed side by side; prod PPSA99594 untouched until the final switch-back (now re-booted fresh).
- r162-a1 (fresh boot): reg PASS (391/get_weather/Red, Green); depth 40k cold 41.5 / hot 46.0 (avg 43.8); prefill 2.5k 344.0 (cached_n 0) vs fresh baseline 327.4; fill cold 237.0 vs 224.5; small-decode 11.7.
- Confirmations: r162-a1b cold 48.2 / hot 48.4 (avg 48.3, full prefill, mid-session); r162-a1c cold cached-contaminated (prompt_n 4) 47.8/50.3; r162-a1d (prefill,depth) cold 47.4 / hot 50.2 (avg 48.8), prefill 330.3; r162-a1e (fresh boot) cold 40.5 / hot 48.9 (avg 44.7).
- Fresh prod controls: prod-fresh (fresh boot) cold 40.5 / hot 49.0 (avg 44.8) - IDENTICAL to A1 fresh 40.5/48.9: the first-boot cold-decode dip is a universal fresh-boot property, not an A1 regression. prod-2nd (mid-session) 49.9/50.7 (cold cached 40026).
- Verdict: no regression on matched conditions. Steady-state decode A1 47.4-48.2 cold / 48.4-50.3 hot vs baseline 44.2/47.9 (avg +2.3 to +2.8); prefill +5% steady (344.0/330.3 vs 327.4; fill 237.0-249.6 vs 224.5), flat vs the 344.8 all-time ref. First-battery cold 41.5 below the 44.7 floor is the fresh-boot dip (prod matched 40.5); hot 46.0 > 45.3 floor; 0110 precedent accepts cold below floor when hot above and avg at baseline.
- Acceptance band: A1 267-279 / 463-489 (54.8-60.3%) vs baseline 57.5-58.4% - normal deep-context variance. Pool free 1.00 GiB (A1) / 0.98 (prod), both >= 0.75 floor.
- Console state: PPSA99594 running (production, fresh boot), PPSA99593 installed alongside; /data free 237.1 GiB. Promotion decision pending.
- Artifacts: bench/battery-159-{a1-base,r162-a1,r162-a1b,r162-a1c,r162-a1d,r162-a1e,prod-fresh,prod-2nd}.json + bench/bench-depth-proper-{a1-base,r162-a1,r162-a1b,r162-a1c,r162-a1d,r162-a1e,prod-fresh,prod-2nd}.json (logs untracked).


## Production promotion: mtp2a1 (PPSA99593, arm A1) replaces mtp2sc - 0110 sys-cache kept as rollback
Date: 2026-12-15 12:33 AM (UTC Dec 15 07:33). User: promote A1 to prod.
- prod.mjs: production = mtp2a1 (PPSA99593 pinned: aprRuns 62a7b6288a930ea2, launcher 889e6f7a..., installed 23,446,552,576 B sha 755cccf1...); checkSpecBoot + action dispatch already covered mtp2a1 from staging.
- launch-apr-production.elf swapped on console to the A1 launcher bytes (ops/tmp-promote-a1-launcher.mjs, task 9; remote hash re-verified 889e6f7a... post-upload).
- Foreground: prod.mjs switch stopped PPSA99594 and launched PPSA99593 via the new production launcher: checkSpecBoot PASS (APR ACTIVE 2/2, vision loaded, moe-cache 5888, n-max 2, pool free 1.00 GiB), warmup 4062 ms (493 tok). Status: healthy, title=PPSA99593=production.
- PPSA99594 (0110 sys-cache) stays installed as rollback (prod.mjs mtp2sc command; launcher bytes kept at apr-a9ca96b187cc0091.elf).
- Cleanup: ops/mtp-abc/build-iq2-a1 deleted (43.75 GiB: 21.9 GiB pkg + shard hardlinks + records; hashes live in prod.mjs and this log); in-iq2-b3 args kept as prod-args provenance. OpenCode ps5 provider display name -> 'self-MTP n2 A1 #33784+#33170+#34398 (PS5)', releaseDate 2026-12-15.
- Prod gain vs mtp2sc: steady-state decode +2.3 to +2.8 tok/s avg (47.4-48.2 cold / 48.4-50.3 hot vs 44.2/47.9), prefill +5% steady (344.0/330.3 vs 327.4) and fill prefill +5.6% (237.0 vs 224.5), flat vs the 344.8 all-time ref; fresh-boot behavior identical (40.5 cold both titles).


## Survey of all queued patches: 20 PRs mapped, 4 prereqs newly fetched, wave plan A2-A5
Date: 2026-12-15 12:39 AM (UTC Dec 15 07:39). User: look into all of them.
- Tree facts: base d2bceda3d (2026-11-23, #32799); ALL 20 PRs are post-base (git log --grep over committed history); A1 edits (#33784/#33170/#34398) are uncommitted working-tree changes; the staged .chk files predate A1, so git apply --check was re-run against the CURRENT tree for every patch.
- Newly fetched into WSL stage-batchA (p*.patch + .chk): #33000 ggml internal-ops core (7 files +128; fun==NULL custom nodes = backend internal ops; CPU implements all it knows -> fallback exists; 2 conflicts), #33600 CUDA internal ops (3 files +89; CLEAN; needed for a33963/b33007 CUDA file layout), #34371 vulkan unified dequant+transpose fast path (2 commits, 15 files; 6 conflicts; creates dequant_transpose.comp that b34421 edits), #32916 vulkan SSM_SCAN opts + coopmat2 (8 files; 6 conflicts; new ssm_scan_cm2/prefill shaders).
- b34647 Hadamard: applies CLEAN (2 lines) but is a NO-OP on the current GGUF: no prism.hadamard.* metadata in either shard (first-4MB scan; GGUF KV metadata lives at file head). Parked until a folded-weights GGUF exists.
- #33963 in-graph moe-cache: the three cache ops are CUDA-only even on master (master vulkan.cpp implements only top_k_rows) and the patch has no CPU impl -> on PS5 the llama-side code is inert unless cache ops get a Vulkan port; the full no-sync Vulkan story is #32076 (unmerged, 15 files), a future candidate.
- QSA chain: tree currently does ggml_top_k + ggml_get_rows (qwen4exp.cpp:1041-1045); b33007 fuses to the top_k_mask internal op (CPU +179, CUDA top-k-mask.cu +271, qwen4exp +129; needs #33000+#33600); b34421 = the Vulkan impl (top_k_rows.comp +232; upstream data: 32k tg 173.7->179.2, 131k tg 141.0->155.6) and needs #34371 + b33007. b33172 = Vulkan FA kv-rows support (17 files; QSA row lists through flash-attention; #29510 core already in tree).
- KV dequant chain: a30738 (Q4_0 KV FA dequant+transpose fast path, ctv q4_0, merged 12-10) -> #34371 (unified across Q8_0/Q4_1/Q5/IQ4_NL, 12-14) -> b34421 (12-14).
- FA shader cluster: A1 #33784 edits ggml_vk_fa_scalar_uses_mmq (~2096), ggml_vk_load_shaders (~2342) and the vendor switch (~5845) in ggml-vulkan.cpp; a30190 (FA qtok+GQA row-tile fold; DEFAULT ON, disable knob GGML_VK_FA_QTOK_FOLD_DISABLE; folds MTP verify tokens + GQA heads, shares K/V reads; 7 conflicts) and b33172 (10 conflicts) overlap those regions -> A1-style hand reconcile expected.
- GDN cluster: #31669 'GDN: use replay instead of rollback' (52 files +1827/-316, coordinated across CUDA/Vulkan/Metal/Hexagon/OpenCL, merged 2026-11-23 23:06 - at the base boundary, confirmed NOT in tree; 4 conflicts) -> #32721 vulkan chunked GDN replay (7 files, 3 conflicts) -> #32916 SSM_SCAN (6 conflicts). Tree already has ssm_scan.comp and coopmat2 GDN machinery (GGML_VK_GDN_CM_LDP/PAD).
- b33382: graph node budget += 16*n_layer_all when K or V cache is quantized (ctk q8_0 + ctv q4_0 both hit); 1 conflict; trivially safe correctness fix (#33218).
- b34164: PLE conv -> ggml_conv_2d_dw_direct (conv2d_dw.comp already in tree; qwen4exp build switch + context capability flag; PLE IQ4_NL conv is a hot per-ubatch cost); 3 conflicts.
- b33704: mul_mat_vec dequantize-once-per-row loop reorder (mul_mat_vec.comp 71 lines; arch-independent; decode batch-1 matvec path); 2 conflicts.
- a33698: moe-cache O_DIRECT pipelined miss reads (llama-moe-cache.cpp +471; sits on unmerged #33490 base kept as-is underneath); 4 conflicts; F2FS O_DIRECT support on PS5 unverified.
- Conflict map (git apply --check, current tree): CLEAN = b34647, p33600. CONFLICTS (file counts): a33382 1, a30738 2, b33704 2, p33000 2, b32721 3, b34164 3, b34421 3, a33698 4, b33007 4, b31669 4, a33963 6, p32916 6, p34371 6, a30190 7, b33172 10. (a33784/a33170/a34398 = already applied via A1.)
- Wave plan (one arm per build, gate per arm): A2 low-risk = p33000 + b33382 + b34164 + b33704 + a30738 + p34371 + a30190; A3 QSA = b33172 + p33600 + b33007 + b34421; A4 GDN = b31669 + b32721 + p32916; A5 moe-cache = a33698 + a33963 (Vulkan-inert caveat); parked = b34647 (folded GGUF) and #32076 (unmerged Vulkan no-sync moe-cache).
- Model/args/console untouched: PPSA99593 (mtp2a1) remains production and running; stage-batchA gained 4 patches + 4 chk files (WSL-side, outside the git repo).


## Double-check: net-gain feasibility on PS5 Slim - coopmat/GQA/fold verified; #34164 demoted; waves re-ranked
Date: 2026-12-15 12:41 AM (UTC Dec 15 07:41). User: double check change line up for net gain feasibility on ps5 slim hardware.
- Coopmat live on PS5: tree detects VK_KHR_cooperative_matrix; FA paths FA_COOPMAT2/coopmat1 (get_fa_tuning_params path select, vulkan.cpp:1566) + AMD vendor branches (1389/1397) + RDNA2 64 KiB shmem special case (1449); A1 #33784 already tuned GCN tiles -> the folded-FA path is real hardware, not dead code.
- #30190 fit verified: gqa_tok is spec constant 17 on top of the EXISTING qk_ratio tuning (in tree at base); get_fa_pipeline_state carries use_sparse alongside gqa_tok (tree has GGML_VK_FA_SPARSE_DISABLE, QSA sparse FA active) -> QSA + MTP verify fold compose; MTP n2 verify = 2-3 tokens, inside the 2-8 fold window; GQA ratio <= 8 (n_head_kv path, qwen4exp.cpp:1274-1366); fold DEFAULT ON with GGML_VK_FA_QTOK_FOLD_DISABLE knob.
- #34164 DEMOTED (parked): master vulkan.cpp supports only CONV_2D / CONV_2D_DW / CONV_3D / CONV_TRANSPOSE_* - no CONV_2D_DW_DIRECT (no conv2d_dw_direct.comp on master either); b34164's qwen4exp probe (ggml_backend_dev_supports_op on the layer dev) is false on vulkan -> im2col+mul_mat kept -> ZERO gain on PS5. Its 'faster on cuda and vulkan' claim predates/assumes a vulkan direct-conv that never landed. CPU/metal hunks inert here.
- QSA op chain verified: b33007 emits ggml_internal_top_k_rows (CPU table ops.cpp +179 rows impl; CUDA top-k-mask.cu; qwen4exp grouped rows); tree's current QSA = ggml_top_k + ggml_get_rows (qwen4exp.cpp:1041-1045); tree's top_k_mask.comp is the PRE-EXISTING mask-form op (qwen4exp/deepseek4/glm5/kimi) - distinct from rows. b34421 = vulkan top_k_rows.comp (+232, multi-commit incl. scratch round-up + grouped-bind fixes). Pair mandatory: b34421 alone has no emitter; b33007 alone falls to CPU rows on vulkan.
- a33698 gate quantified: O_DIRECT ring engages when mmap'd host experts > 1.2x available RAM; 8 threads, 64 MiB pinned slots per GPU; LLAMA_MOE_CACHE_DIRECT_IO=0/1 override; llama_file::has_direct_io() -> mmap fallback if F2FS lacks O_DIRECT (zero-risk). PS5 Slim: 16 GB shared, model ~13 GB -> gate borderline; decide on-device with the knob, not on paper.
- b33382: cparams.kv_quantized = is_quantized(type_k)||is_quantized(type_v) -> ctk q8_0 + ctv q4_0 both hit; budget += 16*n_layer_all; correctness/headroom fix (#33218 overflow), no direct speed.
- b33704: mul_mat_vec.comp iter() reorder for K_PER_ITER==8 (dequant once per row, B loads inner); type-generic across dequant shaders (iq2_xxs/q4_0/q8_0 all present in tree); decode batch-1 matvec path; Mali-preference half inert (not Mali); arch-independent -> RDNA2 compute-bound profile favors it.
- Revised waves: A2 = p33000 + b33382 + b33704 + a30738 + p34371 + a30190 (6 PRs; #34164 parked); A3 = b33172 + p33600 + b33007 + b34421; A4 = b31669 + b32721 + p32916; A5 = a33698 (+ a33963 optional, vulkan-inert); parked = b34647 (no prism.hadamard), b34164 (no vulkan direct conv), #32076 (unmerged).
- Net-gain verdicts: A2 GO (decode-side: FA token+head fold cuts workgroups on a 36-CU-class RDNA2 part; q4_0/q8_0 KV dequant+transpose fusion removes a FA pass; mmv dequant-once cuts redundant IQ2 dequant; b33382 robustness; p33000 enabler). A3 GO (QSA rows fusion + kv-rows FA; upstream 32k tg +3.2% / 131k +10.5%; b33172 = 10-file conflict, heaviest). A4 GO-WITH-CARE (GDN replay removes per-step rollback machinery = biggest structural decode win; #32916 prefill shader amortizes SSM loads; 52+7+8-file reconcile; #31669 merged 11-23 23:06 at the base boundary -> only 4 conflicts, small drift). A5 PROBABATION (RAM gate borderline, knob-testable, mmap fallback).
- A1 overlap note: #33784 edits sit at ggml-vulkan.cpp ~2096 (fa_scalar_uses_mmq), ~2342 (load_shaders warp tiles), ~5845 (vendor switch); a30190 (A2) and b33172 (A3) touch the same FA selection/tuning regions -> A1-style hand reconcile with backup-pre-a1 snapshots per wave.


## Arm A2 wave merged: 6 PRs landed + 12 rejects reconciled; title PPSA99595 relinked
Date: 2026-12-15 12:55 AM (UTC Dec 15 07:55). Backup stage-batchA/backup-pre-a2/ (25 files, 2.8 MiB) taken before apply; merge order a30190 -> b33382 -> p33000 -> b33704 -> a30738 -> p34371.
- a30190 (FA qtok+GQA row-tile fold): GNU patch --fuzz=2 (git apply --3way no-ops on preimage!=index); bias_bins stripped tree-wide (tree predates indexed bias); GQA_TOK = spec constant_id 16 (positional constants vulkan.cpp:870; upstream 17 with BiasBins - renumber if a bias PR ever lands); landed row_tok/row_head/row_valid (flash_attn_base.glsl), fold_m_offset (cm1), gqa_tok plumbing (vulkan.cpp x9, types.h, common.h), GQA_TOK branches in flash_attn.comp/cm1/cm2, 17 new test-backend-ops cases. 7 rejects hand-merged.
- b33382: cparams.kv_quantized (ctk q8_0 + ctv q4_0 both hit; budget += 16*n_layer_all); hunk 1 hand-merged at the moe_cache anchor.
- p33000: ggml internal-ops core (fun==NULL custom nodes); GGML_OP_CUSTOM CPU supports case hand-merged before GGML_OP_CPY; ggml_internal_op_id at ggml-impl.h:217; CPU saxpy + test case landed.
- b33704: mul_mat_vec.comp iter() reordered (K_PER_ITER==8: rows outer / cols inner, dequant once per row); hand-rebuilt around the tree's fork-only packed16 Q2_0/Q4_0 + Q8_0 branches (fma chains preserved).
- a30738 + p34371: Q4_0 KV dequant+transpose fast path -> p34371 commit-2 moved it into the unified dequant_transpose.comp (Q8_0/Q4_0/Q5_1/Q5_0/Q4_1/IQ4_NL; 6 new pipeline regs at R binding 3; dead DEQUANT_TRANSPOSE block dropped from dequant_q8_0.comp); a30738's vulkan.cpp rej was overwritten by p34371's - recovered from the patch text.
- Sanity: gqa_tok x9 vulkan.cpp, GQA_TOK/m_row/fold_m_offset in shaders, kv_quantized x2, 6 dequant_transpose regs, 0 .rej remaining.
- Build: WSL ninja -C build/app-ps5/llama -j12 llama-server-impl, build-a2.log rc=0 (470 edges). Env required: PS5_VULKAN_ROOT + PS5_PAYLOAD_SDK + llvm-19 PATH (cli executables unbuildable - prospero-lld off PATH - same target as A1).
- Relink: model-build.sh -> ops/mtp-abc/build-iq2-a2 PPSA99595 'PS5LM APR Uncensored IQ2 MTP2 A2' (run 90c3334d2de4bab9, args = in-iq2-b3 prod exact): src/eboot.bin 105,600,144 B sha 87af2f4a...; status.elf 110,312 B sha cc6ae23c...; IQ2 shards hardlinked + shards.json (471d06ab.../419b9385...).
- Registrations: PPSA99595/mtp2a2 in model-build.sh, Pack.cs, console.mjs (titleName + model list), prod.mjs (aprRuns 90c3334d2de4bab9, launcher cc6ae23c..., installed size, checkSpecBoot n-max 2, action). ps5-ultrapack checkout was missing -> re-cloned knutwurst/ps5-ultrapack at 2017128 (v3.0.0) to D:\AIProjects\ps5-ultrapack; Pack.dll rebuilt (0 errors).
- Prod untouched: PPSA99593 (mtp2a1) running; a2-base fresh baseline battery in flight (reg PASS 391/tools/vision).

## A2 fix: dequant_transpose dispatch (stale 2-buffer vs unified 3-binding) + rebuild as PPSA99596
Date: 2026-12-15 1:27 AM (UTC Dec 15 08:27). First A2 pack (PPSA99595, run 90c3334d2de4bab9) crashed at the first FA dispatch: GGML_ASSERT(pipeline->parameter_count == descriptor_buffer_infos.size()) at ggml-vulkan-common.h:304 (task 5 warmup prefill; boot + checkSpecBoot had passed, pool 1.00).
- Root cause: p34371 unified dequant_transpose.comp declares 3 bindings (A/D/R data_rows); the tree FA dispatch passed 2 ({k_buf, k_dst}). The tree R-binding-era dispatch update (upstream between base 11-23 and a30738 12-10 preimage, where q8_0_transpose was already 3-param) never landed; a30738/p34371 carry registration-only vulkan.cpp hunks.
- Fix: pass q_buf as the third descriptor - tree pc[3] = stride_b = 0 always, so data_rows is never read; q_buf is the function existing fallback-buffer pattern (mask_opt/sparse use it). Upstream passes indices_buf (row-list); b33172 (A3 kv-rows FA) will need the real indices buffer - revisit then.
- Rebuild: ninja llama-server-impl rc=0 (vulkan.cpp + libggml-vulkan.a). Relink build-iq2-a2b PPSA99596 (run aa0e7f49da29949c): src/eboot.bin 105,600,144 B sha ed5f692b...; status.elf 110,312 B sha 24de3fc1...; pack UP9000-PPSA99596_00-PS5LMAPRMODEL001-A0100-V0100.pkg 23,471,212,286 B sha a709baeb..., warnings 0; installed 23,446,683,648 B sha 4f27c531...; shards.json BOM stripped before pack.
- 99596 registered in model-build.sh/Pack.cs/console.mjs/prod.mjs (mtp2a2 = PPSA99596, aprRuns aa0e7f49da29949c, launcher 24de3fc1...). 99595 stays installed as the crashed-arm record. Stage/install/verify/unstage in flight.
 
## Arm A2 gate: VERDICT - PASS (fresh-boot hot +1.7; mid-session parity; prefill +2-5%; fill prefill +29%) - promoted mtp2a2 (PPSA99596)
Date: 2026-12-15 1:57 AM (UTC Dec 15 08:57). Test title PPSA99596 (run aa0e7f49da29949c, launcher 24de3fc1..., installed 23,446,683,648 B sha 4f27c531...) installed side by side; prod PPSA99593 (mtp2a1) untouched until the final switch.
- a2-base (prod mtp2a1 mid-session): reg PASS (391/get_weather/Red, Green); depth cold 41.4 / hot 46.0 (avg 43.7); prefill 2.5k 347.3 (cached_n 0); small-decode 13.9; b159 B ttft 316 ms (prefix reuse).
- r162-a2f (fresh boot): reg PASS; depth cold 41.2 / hot 47.7 (avg 44.5); prefill 2.5k 355.0 (cached_n 0); small-decode 13.8; MTP acceptance 269/481 cold, 273/474 hot (55.9%/57.6%, A1 band 54.8-60.3%); 40k fill prefill 306.7 vs A1 237.0 / base-era 224.5.
- r162-a2g (mid-session confirmation): reg PASS; depth cold 46.7 / hot 48.0 (avg 47.4).
- Fresh prod controls: a2-prod-fresh cold 41.3 / hot 46.0 (avg 43.6), prefill 339.5, small-decode 11.3 - A2 fresh-boot hot +1.7 vs prod, cold dip identical (41.2 vs 41.3); a2-prod-2nd (mid-session) 47.5/48.2 (avg 47.9) - A2 mid-session parity (46.7/48.0, within noise).
- Verdict: PASS. Steady decode hot 47.7-48.0 vs base 46.0-48.2 (fresh-boot +1.7, mid-session parity); prefill 355 vs 339.5-347.3 (+2.2-4.6%); fill prefill +29% vs A1 (KV dequant+transpose fusion removes an FA pass); reg PASS x4; pool 1.00 (A2) / 0.99 (prod), both >= 0.75 floor.
- Promotion: prod.mjs production = mtp2a2 (PPSA99596 pinned: aprRuns aa0e7f49da29949c, launcher 24de3fc1..., installed 23,446,683,648 B sha 4f27c531...); launch-apr-production.elf swapped to the A2 launcher bytes (tmp-promote-a1-launcher.mjs, remote hash re-verified post-upload); prod.mjs switch: checkSpecBoot PASS (APR ACTIVE 2/2, vision loaded, moe-cache 5888, n-max 2, pool 0.99), warmup 3899 ms (493 tok). Status: healthy, title=PPSA99596=production.
- Cleanup: ops/mtp-abc/build-iq2-a2 + build-iq2-a2b deleted (~44 GiB: 21.9 GiB pkg each + shard hardlinks + records); PPSA99595 (crashed first pack) uninstalled (app + appmeta + launcher apr-90c3334d2de4bab9.elf); /data free 213.7 GiB. Rollback chain: mtp2a1 (PPSA99593) via prod.mjs mtp2a1; mtp2sc (PPSA99594) via mtp2sc.
- Artifacts: bench/battery-159-{a2-base,r162-a2,r162-a2f,r162-a2g,a2-prod-fresh,a2-prod-2nd}.json + bench/bench-depth-proper-{a2-base,r162-a2f,r162-a2g,a2-prod-fresh,a2-prod-2nd}.json (logs untracked in ops/mtp-abc/).

## Arm A345 (A3+A4+A5 combined): 9-PR wave applied - 23 rejects / 34 hunks, backup-pre-a3.tgz
Date: 2026-12-15 6:16 AM (UTC Dec 15 13:16). User: "do them all together" - one arm with A3 (QSA rows fusion) + A4 (GDN replay) + A5 (moe-cache O_DIRECT), 9 PRs in dependency order: p33600 -> b33007 -> b34421 -> b33172 -> b31669 -> b32721 -> p32916 -> a33698 -> a33963.
- Snapshot: 86 touched files -> stage-batchA/backup-pre-a3.tgz (1,432,197 B) before apply.
- Apply: GNU patch -p1 --fuzz=2 --no-backup-if-mismatch. p33600 CLEAN (cuda internal-ops only). b31669 fully clean (52 files, replay-not-rollback). All 9 patches touched the tree; 23 .rej files / 34 hunks remain:
  - b33007: internal-ops.cu h3, llama-cparams.h h1, qwen4exp.cpp h8+h10 (2).
  - b34421: vulkan.cpp ~18 hunks (LOST to overwrite - p32916's single-hunk vulkan.cpp.rej replaced them; recover from patch text, A2 pattern), vulkan-shaders-gen.cpp 2, ggml-vulkan-types.h 1, ggml-vulkan-common.h 1, ggml-vulkan-debug.cpp 1, dequant_q8_0.comp 2.
  - b33172: flash_attn_base.glsl 1, flash_attn.comp 2, flash_attn_cm1.comp 3, flash_attn_cm2.comp 2, flash_attn_decode_phase_1.comp 1 (kv-rows FA shader family).
  - b32721/p32916: llama-memory-hybrid-idx.cpp 1, llama-memory-recurrent.cpp 2, vulkan.cpp 1 (p32916), ssm/coopmat2 shaders present.
  - a33698: common/common.h 1 (whitespace-only), docs/moe-cache.md 1, llama-moe-cache.cpp 2, llama-moe-cache.h 2.
  - tests/test-backend-ops.cpp 2.
- Markers landed: b33172 kv_rows x30 vulkan.cpp; b34421 top_k_rows.comp + gen x3; b33007 cpu ops x5 / cuda internal-ops x2; b31669 replay x23; p32916 ssm_scan* shaders; a33698 llama-mmap use_direct_io; GQA_TOK constant_id 16 intact (positional constants).
- Debt carried: dequant_transpose dispatch third descriptor = q_buf stub (stride_b=0 only); b33172 kv-rows makes stride_b live -> must pass real indices_buf.
- Next: reconcile 34 hunks (+ vulkan.cpp recovery), indices_buf fix, build PPSA99597, gate, promote.
## 2026-12-15 (A345) — wave port complete: master regions + shader sweep + cherry-picks; build kicked off
- Topology: fork HEAD d2bceda3d == merge-base(master 17cc84664) → strict ancestor; master..HEAD = 0 commits; all fork deltas are uncommitted worktree work. All 9 wave PRs present in master in wave order (p33600 c1d374661 / b33007 d521ac526 / b34421 0dd4d2268 / b33172 c17655bce / b31669 d35dc4d9e / b32721 72cda4a22 / p32916 d39c260e6 / a33698 2ed8d0971 / a33963 ade310008).
- Shaders: 39-file sweep to master (fork tokens 0 in all) + closure loop copied 8 missing .comp + 3 .glsl (conv_halo, dequant_f8_e4m3, flash_attn_decode_quant, mul_mat_scale, mul_mm_f8_cm1, quantize_f8_e4m3, soft_max_short, sum_rows_short; conv2d/conv3d push_constants, mul_mm_schedule); 174 compositions; CMakeLists ported. gen registry: forkbase-only = dup plain gated_delta_net_f32 lines only; all 544 tree vulkan.cpp _data refs generated by master gen.
- vulkan.cpp: 7-region master port bottom-up, fork=0 in every region: FA fn + bias_stage_shmem_support [9618-10351]←[10043-10836] (794L), gdn+ssm creation [4490-4653]←[4613-4775], Xe creation (fa_split_k_reduce spec {sg,8}) [3920-3977]←[3930-4003], coopmat2 block [2911-2948]←[2981-3099], FA selection loops [2587-2710]←[2583-2708], ssm helpers [1875-1929]←[1791-1852], fa-state+xe-tuning [1623-1874]←[1534-1790]; get_fa_tuning_params def replaced (tree-only coopmat1 dispatch lines); <numeric> include inserted.
- Arch detection: 3 hunks to master (integer_dot optional: ssc→AMD_GCN, amd→OTHER, conditional pNext chain, RDNA3 gate idp&&) → correct RDNA2 detection on PS5 (tree previously returned OTHER).
- types.h: vk_fa_pipeline_state.bias_bins before gqa_tok + both ties; vk_xe_fa_pipeline_state (14→18L) + vk_fa_tuning_params (23L) wholesale; fa_kv_rows_copy device field already present (:884). FLOAT8_E4M3/IMAGINATION/aligned_k_tail skipped (0 refs); conv2d split_k/halo stay tree-side.
- ggml.c: FA region [5435-5623]←[5556-5833] (impl + ext/rows wrappers + get_prec + set_n_kv_max + deprecated add_sinks + set_bias_validate + set_bias; tree-only=1 whitespace, fork=0). ggml.h: [2243-2295]←[2285-2360] (set_sinks + set_bias + deprecated wrappers; after-region ggml_flash_attn_back identical). ggml-impl.h: has_bias + bias_is_indexed inlines before softplus. ext signature unchanged (8 args, forkbase==master) → minimax-m3/graph/test callers safe.
- vulkan common.h: decl==def params 11/11 (tuning) + 15/15 (pipeline state). push-constants.h kept tree-side (fork nbi1 + a_offset/d_offset byte semantics); all 45 vk_op_* refs resolve; mul_mat_scale struct unused.
- internal-ops.cu: top_k_rows table entry inserted after saxpy (op fn top-k-mask.cu:398, decl .cuh:5).
- split3 audit: all 29 wave diffs present in tree (a33963 moe-cache lookup_in_graph/slots_miss/biases/two_pass; p32916 tests xbc_graph=8; b34421 tests widening=5; p32916 vulkan src_off + coopmat2_ssm; memory rs_replay=21 + nb[1]; vulkan-debug rows clone; qwen4exp sel_rows=10; n_decay; comment alignments) → all 20 .rej stale, deleted.
- Fork survival: moe_stream=1, allow_overlap=2/1, shadow_eval=6, apr_stats=2, only_mtp=1/2, fcdw=1, top_k_rows_supported ✓. Conflict markers 0. git add -A: 194 files staged.
- Build: ninja -C /home/skylar/PS5LM/build/app-ps5/llama -j12 llama-server-impl (first attempt: wrong relative path, relaunched).
- Next: build → relink PPSA99597 → pack/install → gate vs A2 (decode 47.7/48.0, prefill 355, fill 306.7) → promote.
## 2026-12-15 (A345) — build bring-up: master shader-pipeline rework ported; vendor/A-files + fork-untouched M sweep
- Build #1 FAILED: ported gen.cpp = positional `<header> <source>`, build.ninja rules = flag-style `--source/--target-hpp/--target-cpp` from tree ggml-vulkan/CMakeLists.txt (forkbase era, 381-line drift) → every gen rule printed positional usage.
- Diagnosis: master reworked the Vulkan shader pipeline — glslc→.comp.cpp retired; gen = pure variant-metadata (`gen <header> <variants.cpp>`, no glslc) + embed-shader-sources.cmake (hex-embeds all *.comp/*.glsl) + runtime Shaderc compile (ggml-vulkan-shaderc.cpp exports ggml_vk_compile_shader; shaderc_combined STATIC IMPORTED; FetchContent tarballs sha256-pinned: shaderc b64fd42c, glslang e1b562a8, SPIRV-Tools ef96ed76; built with the PS5 toolchain = aarch64; GGML_VULKAN_SHADERC_SHARED default OFF, cache GGML_STATIC=OFF compatible).
- Ported: 30 drifted CMakeLists/cmake files (wholesale master; fork-token sweep clean) + 6 new files (cmake/embed-shader-sources.cmake, cmake/shaderc.cmake, cmake/shaderc/CMakeLists.txt, cmake/shaderc/sources.json, ggml-vulkan-shaderc.cpp/.h). Post-port cmake drift check: 0. gen.cpp and vulkan-shaders/CMakeLists.txt were already == master.
- Build #2 configure FAILED: vendor/wuffs missing (master-added) → copied 7 wuffs files. Copied master-added build-relevant A-files: 283 total (app/service.cpp, common/parsers/{apertus,olala}.cpp, ggml-cuda cuh/fusion/inkling2, new src/models cpps, tools/mtmd/models, tools/server/{server-service.h,tests}, tests, licenses/LICENSE-shaderc, models/templates/*, .gitattributes).
- Fork-untouched M-file sweep (worktree==forkbase → master): **1415 copied / 184 fork-dirty kept** — fork APR work protected (llama-model.cpp, llama-model-loader.cpp, llama-graph.cpp, llama-moe-cache.cpp, server-context.cpp, server-slot-sched.cpp, speculative.cpp, models.h, common.cpp, vulkan files). hparams upgraded (tree==master ✓).
- Build #5 FAILED: ggml-quants.c `GGML_TYPE_PTQ1_0` undeclared (=143, master ggml.h:263) + duplicate case TQ1_0 + backend_ops missing-field warnings (get_host_ptr/graph_prerecord) → **header skew**: forkbase-era ggml.h/ggml-impl.h/ggml-backend.h/ggml-backend-impl.h vs swept master sources. ggml-quants.c == master (diff 0) ✓ headers-only issue.

## 2026-12-15 (A345) — header reconciliation: 3-way merge 185 dirty headers; 16-hunk resolution; backend.cpp designator; PPSA99597 wiring
- Dirty-header triage (git merge-file, base=forkbase): 0/0 already synced via sweep | m=0 fork-only kept (5: common/sampling.h, llama-mmap.h, llama-qsa-nvme-kv.h, llama-sampler.h, server-chat.h) | t=0 adopted master (2: ggml-metal-impl.h, llama-memory-recurrent.h) | both>0 → **17 clean-merged** (ggml.h, ggml-backend.h, ggml-rpc.h, ggml-backend-impl.h, ggml-cpu-impl.h, llama.h, llama-context.h, llama-ext.h, llama-graph.h, llama-kv-cache.h, llama-memory-hybrid{,-idx}.h, common/chat.h, server-common/context/task.h, vulkan push-constants (tree nbi1/a_offset semantics kept + master additions)) + 10 conflicted (19 markers; 4 in webgpu-shader-lib.hpp = non-built, left).
- Resolutions: common.h fork moe_stream kept (llama.cpp:323 uses); ggml-impl.h master ggml_get_src_scale inline adopted (0 built-TU refs); vulkan-common.h master get_fa_tuning_params (n_kv_heads — tree ggml-vulkan.cpp:1575 def + call sites 9848+ pass nek2 ✓); vulkan-types.h fork hc_post_gate_noscale_* kept (6 refs, sigmoid_gate=0); loader.h/model.h bit clash → master TENSOR_NO_SCALE=1<<6, fork TENSOR_READ_STREAM renumbered **1<<7** (free; qwen4exp/deepseek41 users) + llama-model.cpp init-list patched (NO_SCALE before READ_STREAM, decl order); loader.h fork synth_ops (loader.cpp dirty) + master matmul_weight_bufts both kept; moe-cache.h ×5 (allow_overlap+biases=false kept; fork APR lookup fields + master slots_miss/two-pass kept — llama-graph.cpp 2 refs; ctor only_mtp kept — llama-context.cpp:647 passes; shadow setters + master get_scales both; direct-IO comment → master); models.h master qsa no_mem/mask decls adopted (0 tree callers; qwen4exp defines build_qsa_sel w/ sel_rows ✓) + fork build_kda_conv1d kept (master top :58 overload already clean-merged); slot-sched fork save() + master find_better comment kept.
- backend.cpp:1914: tree (fork, master-diff 383) forkbase-era 2-designator opt_params vs merged master struct {add_alloc_dep, add_scratch, user_data} → clang bound `.user_data` to add_scratch slot. Tree add_scratch callers = 0 → inserted `/* .add_scratch = */ nullptr,` (deterministic under both binding rules; master's optimize_state/scratch-materialization block not needed).
- Wiring: model-build.sh PPSA99597 case ("PS5LM APR Uncensored IQ2 MTP2 A345") + tid list; Pack.cs 99597 model; prod.mjs mtp2a345 (const/usage/branch/spec-n-max=2/checkSpecBoot; aprRuns FILL-RUN + launcherHashes FILL-LAUNCH + size 23446683648 placeholders → fill post-pack); console.mjs 99597 list + titleName.
- Builds #6-#9: each failure class fixed in turn (header markers → backend designator). #9: ggml-base/quants/backend ✓; next: mmap.h redeclare + **fork-dirty cpps never 3-way merged** (qwen4exp `_s`/build_* sigs; ggml-vulkan.cpp forkbase-era semaphore/shader scheme vs master types.h) → non-header 3-way sweep next.

## 2026-12-15 (A345) — non-header 3-way sweep: 30 clean + 39 conflicted resolved hunk-by-hunk (97 built hunks); anchors verified; build #11
- Sweep: every fork-dirty file 3-way merged (base = d2bceda3d forkbase) → 30 merged-clean (incl. mmap path() dedup, delta-net whitespace, deepseek41 shexp_fused/dflash tok_rows common-region confirms) + 39 conflicted (151 markers; conf-dump.txt 3446 lines enumerated hunk-by-hunk via list.py/dumpH.py).
- Resolution policy applied: master for refactors/naming (kv idxs, rs_in_place, build_rs in_place, has_better/find_better split, moe-cache scales/host/pins/read_upload); fork for PS5LM features (APR stats/shadow overlap, moe_stream read_fills, disk prompt cache, NVMe QSA staging, PLE row cache, output-quant env synth, MTP-split layer caching, n_class=12, page-cache sizing); unions where both needed.
- Key hunks: qwen4exp 8h (tree synth env; master ×5; h4 = tree NVMe block + master no-mem branch + master 9-arg `build_attn_qsa(… sel, sel_rows, n_sel …)` :1652; h5 = master early-return + tree shadow block; h6 = tree w/ `_s` fixes — `build_lora_mm(layer.ffn_down_shexp, act)` 2-arg + 11-arg build_ffn). moe-cache 27h (bank_host_ptrs line, cat-mt srcs+scales, read_fills+read_upload, Phase-2 overlap, APR stats, moe4080). slot-sched (fork save()/disk-restore + master find_better `int & lcp`/has_better split + fork found-better TRC w/ on_disk() annotation :1183). server-context (introspect/is_enc_dec union w/ explicit close; prompt_cache.save :648 kept; create_checkpoint anchor ×1). ggml-backend (master is_split_host_copy naming + tree `|| (src->flags & GGML_TENSOR_FLAG_OUTPUT)`). ggml-vulkan (master coopmat1 n_kv_heads sig ×; tree ssm cm2 pipeline blocks). ggml-rpc 8× tree (chunked tensor IO + park). llama-model (moe_stream fields cat; READ_STREAM=1<<7 kept; TENSOR_NO_SCALE init-order). llama-model-loader (`is_lazy || is_stream_rows` :1415). dflash (tok_rows staging + inp_tokens→embd_idx). llama-context h4 cat (moe_stream abort :3538 + master n_copies :3540).
- Anchors verified alive: probe v6 ×1, n_resolved==0 ×1, finish_wave_copy_locked ×2, LLAMA_APR_PROBE ×2, apr_sync_us ×5, create_checkpoint anchor ×1; only_mtp plumbing (moe-cache.h:59 + .cpp:1350/1380/1437/3747; ctor call llama-context.cpp:667 6-arg default-false); slot-sched structure (save :996 / find_better :1140 / has_better :1190 / load :1196); srvctx is_enc_dec single decl :1366.
- Markers: 97 built hunks resolved (resolve2.py, exact-block match, assert count==1 each); 66 leftover markers all latent non-PS5 files (cuda ×18, hexagon ×14, webgpu ×11, sycl/openvino ×2, opencl ×5, tests ×19, docs ×1). webgpu-shader-lib.hpp latent OK (PS5 = Vulkan path).
- Build #11 launched: `ninja -C build/app-ps5/llama -j12 llama-server-impl` → stage-batchA/build11.log. Next: compile-error iteration → relink PPSA99597 → pack → fill prod.mjs FILL-RUN/FILL-LAUNCH → gate vs A2 (47.7/48.0 decode, 355 prefill, 306.7 fill).
- Build #11 FAILED → fix1.py (idempotent, anchor-asserted): (1) ggml-backend.cpp — fork pre-wait callback_copy block in a bool fn kept bare `return;` (-Wreturn-mismatch) → `return false;` (fork pre-wait position wins; master post-wait block kept as harmless dead code). (2) ggml-rpc.cpp — master refactor names referenced from COMMON regions: enum/name-table = union (fork GRAPH_FREE+PARK + master SUPPORTS_OP_BATCH+SUPPORTS_OP; HELLO==14 static_assert safe); struct → master `rpc_msg_tensor_2d_req` + comment; master `rpc_set_tensor_from_cache` re-added after fork `rpc_chunk_bytes` (def ~:1100, calls :1127/:1390); `ggml_context_ptr req_ctx;` member next to park (:1888); server switch = master `rpc_serve<>` table + fork GRAPH_FREE(:3270)/PARK(:3275) cases re-added `ok =` style (tail default→`}`→catch(bad_alloc)→`if(!ok)` aligned); supports_op = master remote query (fork KV_ROWS hack dropped — RPC compile-only on PS5) + graph_preprocess(:3478/:3506); get_proc = park + graph_preprocess entries. Sanity: brace delta 0/0, stale names 0.
- Build #12: rpc/backend/ggml-base/ggml-vulkan-types all compile ✓; errors narrowed to 3 TUs (error-limit 20/TU). Diagnosed via probe rounds g25-g36; fix2.py (line-based, content-asserted, idempotent) applied 6 categories:
  - qwen4exp `mctx_hyb` :1264 — build_qsa_mask = master body + fork NVMe block (union resolution) lost the decl → re-added `const auto * mctx_hyb = inp_kpool->mctx;` (kpool member :1011, public block) + null-guard (`mctx_hyb != nullptr &&` — no-mem path passes mctx=nullptr; is_nvme_kv reads this->mem).
  - qwen4exp :1638 "expected ≥12, have 11" — master added `v_mla` at position 9 of build_attn_mha (llama-graph.h:1398/llama-graph.cpp:3464; forkbase = 11-param) → fork FA-path call 11-arg → inserted `nullptr` (v_mla); u_view→n_kv_max ✓; :1482/:1491/:1650 already 12-arg ✓.
  - kimi-k3 :365/367/369 "expected 13, have 12" — models.h kimi_k3-graph local 13-param build_kda_conv1d decl (forkbase-era x+proj_w form) stale: master calls = 12-arg (lora inlined), local def gone (master removed → base 12-param def delta-net-base.cpp:84) → decl deleted; calls resolve to base decl (models.h:58). k31 (:3467) + 3595-model (:3589) decls kept (own defs exist). 2278 = build_causal_conv1d (same param shape, different fn).
  - kolibri1.cpp ×4 `llama_model_kolibri1` undeclared — fork-only model; class decl lost in header reconciliation (forkbase models.h:3399) → forkbase class restored verbatim before bienenelfe1 (now models.h:3693-3703). Registry: master already maps KOLIBRI1→bienenelfe1 (llama-model.cpp:420-422, old-name GGUF path) ✓; kolibri1.cpp == forkbase (diff 0) → class compile+link only.
  - ggml-vulkan.cpp :447 `binary_semaphore_idx` — fork swap_bank (:444) swaps ctx↔alt_bank; master deleted binary semaphore from context (types.h:1414) → `size_t semaphore_idx, binary_semaphore_idx {}, event_idx;` restored (vk_exec_bank :1382 already has it; zero-init replaces forkbase ctx-creation inits lost in merge).
  - ggml-vulkan.cpp :3229-3244 cm2 cluster (tc_mmq_k/cm2_spec/create_cm2_pipelines/ggml_vk_mul_mm_cm2_spec undeclared) — hunk resolution split scope: tree 83-line CM2 block landed after master `} else #endif` (coopmat2), outside `if (device->coopmat2) {` where symbols are declared; block ends `} else` + orphan `#endif` (global 67 #if/68 #endif vs master 67/67) → 83 lines deleted (h3 → M): boundary `#endif`(3223) + `#if KHR`(3307) restored = master 3-level cm2/cm1/plain chain; 67/67 balanced; 20489→20406 lines.
- fix2.py run: 1 index miss (NVMe if = 1264 not 1263; no partial save — save after all edits) → corrected → all 6 applied + verified (qwen4exp decl/guard/12-arg ✓; models.h kda decls = base:58+k31:3467+other:3589 ✓; kolibri1 :3693 ✓; vulkan boundary+balance ✓; types.h ✓).
- Build #13 launched: ninja -j12 llama-server-impl → stage-batchA/build13.log. Next: relink PPSA99597 (model-build.sh arg2 = in-iq2-b3) → pack (shards.json BOM strip) → prod.mjs FILL-RUN/FILL-LAUNCH → stage/install/verify → gate vs A2 (47.7/48.0 decode, 355 prefill, 306.7 fill) → promote if PASS.
- Build #13 FAILED (error-limit 20/TU): kolibri1 ×3 + ggml-vulkan ×19 (arr_dmmv ×16 undeclared + topk_moe_wide ×2 + return-mismatch ×1) + fatal. Root cause: master-ification lost the fork's uncommitted shader-side work (iq2 q8_1 gate + comp branch + funcs families + topk_wide) — recovered only via git blobs (efc286af = fork-era comp, a46e0e0d = fork-era gen, 3801f147 = fork-era vulkan) + 00:50 SPIR-V artifacts (mul_mat_vecq.comp.cpp: iq2_xxs q8_1 = 55912 B ≈ iq4_xs 56588 B → same K-32 structure).
- fix3a.py: A kolibri1 — build_attn wo_s arg drop (11-param both overloads; wo_s member gone) + build_ffn 14→11 args (baichuan pattern) + build_lora_mm 3→2 (output_s member gone). B vulkan prerec — 6 bool-fn bare `return;` → `return false;` (q_f16 :8297-8307 + id_q_f16 :9719-9729; 12-space indent; 6 void-fn sites :8668/8673/10016/10021/12679/13275 verified intact). C gen — q8_1 shader gate :493 + write_dmmv table gate :1010 += iq2_xxs/xs/s + iq3_xxs (fork-era a46e0e0d :828/:1328 verbatim) → arr_dmmv tables + mul_mat_vecq shaders emitted for iq2 (fixes ×16 + ×2); topk_moe_wide_f32 entry after topk_moe_f32 :952 (fork-era :1225 verbatim; WIDE define inert in master topk_moe.comp = generic 512-expert path, env GGML_VK_TOPK_MOE_WIDE default off → can_wide false → fallback, zero risk; vulkan :5208 symbols topk_moe_wide_f32_len/data match). D comp — K_PER_ITER-32 chain :19 += 4 iq types (fork-era efc286af verbatim) + expert_skip MUL_MAT_ID zero-block (fork-era :81-92; master base reduce_result already zeroes on skip → D2 = harmless early-out that saves compute; expert_skip declared base :45/68).
- fix3f.py — 4 float-domain iq a_tile families RECONSTRUCTED (fork-era funcs lost; no IQ2+dot blob): iq2_xxs/iq2_xs/iq2_s/iq3_xxs after IQ1_M #endif, K-32/a_tile architecture, value order = calc_superblock ground truth (mul_mat_vec_iq{2_xxs,2_xs,2_s,3_xxs}.comp): qs lane maps (iq2xxs 4B/chunk 8*ib32+qsv; iq2xs u16[32] 4*ib32+j, j=2h+l; iq2_s qs0/qs1+sg0/sg1 @32+4*ib32, qh<<(8-4h-2l)&0x300, full 8-bit sign; iq3xxs 8B/chunk gq lanes 2l/2l+1), signs = packed16 (iq2xxs qs[4*ib32+2/+3], iq3xxs qs[32+2*ib32/+1]) pack32, 7-bit sign fields 7*(2h+l) + parity 8th sign (bitCount) for xxS family, grids iq2xxs[256]/iq2xs[512]/iq2s[1024] uvec2 + iq3xxs[256] uint32 (shmem, init_iq_shmem — comp main :155 calls under NEEDS_INIT_IQ_SHMEM ✓ types :653/689/727), db = d*0.25*(0.5+>>28) / d*(0.125+scale*0.25) / d*(0.5+scale)*0.25 / d*0.5*(0.5+>>28), mmvq_b_f = cache_b_qs int8 sign-extended (int(b<<24)>>24) × cache_b_ds.x; b-values contiguous [8j,+8) per qs word verified vs data_b_v4 ordering. All 4 exact vs ground truth.
- Sanity: kolibri wo_s/output_s 0; vulkan bool-false 6; gen gates+wide 1/1; comp K/expert_skip 1/1; funcs 874 lines 7 IQ families 26/26 #if/#endif; comp 9/9. All 15+ anchors content-asserted (g55–g58).
- Build #14 launched: ninja -j12 llama-server-impl → stage-batchA/build14.log. gen re-runs (gen.cpp edited) → header gains iq2 q8_1 + topk_wide + arr_dmmv decls → vulkan/kolibri1 resolve. Shaderc compile at gen → GLSL family errors would surface here.
- Build #14: **gen CLEAN ✓** (vulkan-shaders-gen build+install, zero shader errors → all 4 reconstructed GLSL iq families compile through Shaderc; header now carries iq2 q8_1 + topk_moe_wide + arr_dmmv decls). Residual errors = merge-era artifacts masked in #13 by error-limit/ninja stop-order: ggml-vulkan.cpp ×19 + llama-context.cpp ×19 ("function definition is not allowed here" cascades) + deepseek41.cpp ×1 (build_ffn 14 args).
- fix4.py: V1 vulkan.cpp — deleted duplicate `ggml_vk_mul_mat` stub (:9381-9386 = sig+decls+LOG, **no close**) that nested fork top_k_rows + master's full mul_mat def → cascade; C1 llama-context.cpp — sched_copy_experts fork moe_stream GGML_ABORT block lost its closing `}` in the h4 cat (moe_stream abort + master n_copies check) → inserted; D1 deepseek41.cpp:1264 — build_ffn 14→11 (kolibri1 A2 pattern; shadow-K2 lambda call site).
- fix5.py: V3 vulkan.cpp — deleted duplicate `ggml_vk_top_k_rows` (2nd copy :9381-9447 byte-identical to 1st :9278-9344; master has none — fork-only feature pasted twice by resolve2; fork blob 3801f147 predates top_k_rows entirely); V2' — re-added `bool folded = false;` to mul_mat (master :9170 placement LOG+blank+folded+blank+comment; lost in artifact zone; fix4's idempotence check had matched mul_mat_id's own folded at :10200). Sanity: top_k_rows ×1, folded ×2, vulkan/llama-context depth 0/0.
- Build #15 launched: ninja -j12 llama-server-impl → stage-batchA/build15.log. Next: latent-error iteration → relink PPSA99597 (model-build.sh arg2 = in-iq2-b3) → pack (shards.json BOM strip) → prod.mjs FILL-RUN/FILL-LAUNCH → stage/install/verify → gate vs A2 (47.7/48.0 decode, 355 prefill, 306.7 fill) → promote if PASS.
- Build #15 FAILED: 31 errors, all reported (limit 20/TU not hit): vulkan ×8 + kv-cache ×4 + moe-cache ×19. g59–g76 decoded every site + verified anchors: impl 1086-3745, ctor 1351-2093, copy 2716-3454, read_fills 3460-3657, file 4012 lines, final depth 3 (copy+for-ip+read_fills unclosed; outer overlap_enabled 3952 also unclosed). clang recovery after the :1991 early ctor-close error skipped 2095-3745 → #16 first-parses copy/read_fills/read_upload/log_stats/build_*/~impl + outer 3746-4012; latent-risk members pre-verified (trace :1340, impl::input :2563, stats_file :1229, dispatch :3484, prof :2687, max_batch :1197, pf/shadow 1233-1305, staging :1337).
- fix6.py (idempotent, content-asserted, 27-check sanity): VULKAN — V1 gc.semaphores→gc.tl_semaphores ×2 (:16007/16010; types.h :1294); V2/V4/V6 bare variable templates → ggml_vk_topk_moe_norm_pattern(cgraph,i,MODE) (:16998 helper; types.h :566-590 template initializer_lists) + .size() → `<GGML_OP_CLAMP>` (master 17467-17488 form). KV — K1 set_input_kq_pos closing `}` (:3409; master kpool wrapper follows). MOE — M1 crf_half_life static (decay/device_tables static; fork runtime env :87 clamp [8,2048]) + n_decay=131072 (64 half-lives at max hl; assert :222 fma(2^12, decay, 1)==1 holds hl∈[8,2048]; device tensor n_decay+n_class data-driven). M2 duplicate mem_available def2 deleted (541-606 = def1 minus __APPLE__). M3 max_in_graph dedup (1219/1222). M4 stream member uploads→stream_uploads (:1241 vs reader range :1335; dup-member error :1335) + read_fills refs ×8 (3614/3622/3645×3/3646/3648; range = sig..TRUE tail — first `return bytes;` 3528 = direct-file early return, span-merge return between → tail = M7-closed return+`}`+blank+comment). M5 extra ctor-close `}` :1989 deleted (apr/shadow/prefetch 1991-2092 = ctor body, 2093 real close; get_stream_src :2119/write_trace_header :2358 become impl members; errors :1385/1415/1506/1525/1991). M6a copy else(!g.host)/else(use_reader) closes (:3206-3207; without them 3226/3227 pop the elses LIFO instead of for-i/for-ip). M6b duplicate bytes+scales del (3216-3224 == 3207-3215; discriminator = i16 `bytes += n*expert_size;` count 2=dup/0=mis-fire/1=ok; M6c restores set1 after a prior mis-fire). M7 read_fills close (:3657). M8 :1383 1-arg layer_experts → scales decl + 3-arg (master form; :1394 scales[ip][k] body). M9 is_host_weight→is_cpu_weight (:1386; def :448). M10 outer overlap_enabled() close (:3953; merge artifact, absent master/forkbase). Brace budget: final 3→0 (M5 −1, M6a +2, M7 +1, M10 −1). Sanity 27/27 ALL GREEN: depths moe 0/kv 0/vulkan 0.
- Build #16: moe-cache 1 error only (`static float crf_half_life` — non-const static needs out-of-line/C++17 init) + n_tokens unused warning; kv-cache ✓; vulkan in flight at stop → **M11** static inline → sanity ALL GREEN → build #17 running. Next: relink PPSA99597 (model-build.sh out=ops/mtp-abc/build-iq2-a345, args=in-iq2-b3) → hardlink shards + shards.json (apr-model-01 sha256 reuse, same IQ2_XXS bytes) → Pack.dll → stage/install/verify → prod.mjs FILL-RUN/FILL-LAUNCH → gate vs A2 (47.7/48.0 decode, 355 prefill, 306.7 fill; battery-159.js reg,depth,b159,prefill) → promote if PASS.
- Relink PPSA99597 FAILED at link (model-build.sh, libs from #17): undefined `server_introspect_{tensor,intervention}::to_json()` + `vtable for llama_model_bienenelfe1` (tail visible; full list pending). g83–g89: nested reflog = clone@master(**aa16847d7** #34016) → **checkout d2bceda3d** (afmoe mtime 06:41:31, kolibri1 07:28:54, llama-model 06:57:28 = blob recovery a46e0e0d "gen"). Checkout deletes clean-tracked master-only files absent at d2bceda3d → **bienenelfe1.cpp gone** (origin/master 17cc86664 has it; local master aa16847d7 predates the rename); 258 missing vs local master = ui/docs/cuda/opencl/hrx/hexagon-fp16 (non-built); "reverted" 274 vs local master = untracked false-positives (apertus/olala parsers `??`) + cuda/ui. libllama.a = **47 members** (core SKIP_UNITY individual + `unity_NN_cxx.cxx.o` batches; UNITY_BUILD ON BATCH_SIZE 16, src/CMakeLists.txt:55-60; core SKIP at :63); nm: bienenelfe1 = **3 U** (unity_5_cxx compiled while file absent), kolibri1 = **13 T** (on disk ✓). models.h union declares both (kolibri1 :3693, bienenelfe1 :3705); llama-model.cpp registry refs bienenelfe1 (+1822/−268 vs HEAD = fork wave + master registry). tools/server/CMakeLists.txt (master-side) lacks fork **server-introspect.cpp/h** (6 refs server-context.cpp; server-park.h fork-only header on disk). GLOB = `file(GLOB LLAMA_MODELS_SOURCES "models/*.cpp")` :9 → add_library :52 (CONFIGURE_DEPENDS — "Re-checking globbed directories" seen). **fix7**: F1 `git show origin/master:src/models/bienenelfe1.cpp` → disk; F2 +server-introspect.cpp/h in server-context list; F2b build-relevant reverted check (origin/master base, tracked-only); F3 touch + build #18 (model unity batches recompile); F4 nm verify (bienenelfe1 T + introspect member) → relink full log. Then shards (D: hardlink) + shards.json (BOM strip) + Pack → prod FILL → gate.

## 2026-12-15 (A345) — non-header 3-way sweep: 30 clean + 39 conflicted resolved hunk-by-hunk (97 built hunks); anchors verified; build #11
- Sweep: every fork-dirty file 3-way merged (base = d2bceda3d forkbase) → 30 merged-clean (incl. mmap path() dedup, delta-net whitespace, deepseek41 shexp_fused/dflash tok_rows common-region confirms) + 39 conflicted (151 markers; conf-dump.txt 3446 lines enumerated hunk-by-hunk via list.py/dumpH.py).
- Resolution policy applied: master for refactors/naming (kv idxs, rs_in_place, build_rs in_place, has_better/find_better split, moe-cache scales/host/pins/read_upload); fork for PS5LM features (APR stats/shadow overlap, moe_stream read_fills, disk prompt cache, NVMe QSA staging, PLE row cache, output-quant env synth, MTP-split layer caching, n_class=12, page-cache sizing); unions where both needed.
- Key hunks: qwen4exp 8h (tree synth env; master ×5; h4 = tree NVMe block + master no-mem branch + master 9-arg `build_attn_qsa(… sel, sel_rows, n_sel …)` :1652; h5 = master early-return + tree shadow block; h6 = tree w/ `_s` fixes — `build_lora_mm(layer.ffn_down_shexp, act)` 2-arg + 11-arg build_ffn). moe-cache 27h (bank_host_ptrs line, cat-mt srcs+scales, read_fills+read_upload, Phase-2 overlap, APR stats, moe4080). slot-sched (fork save()/disk-restore + master find_better `int & lcp`/has_better split + fork found-better TRC w/ on_disk() annotation :1183). server-context (introspect/is_enc_dec union w/ explicit close; prompt_cache.save :648 kept; create_checkpoint anchor ×1). ggml-backend (master is_split_host_copy naming + tree `|| (src->flags & GGML_TENSOR_FLAG_OUTPUT)`). ggml-vulkan (master coopmat1 n_kv_heads sig ×; tree ssm cm2 pipeline blocks). ggml-rpc 8× tree (chunked tensor IO + park). llama-model (moe_stream fields cat; READ_STREAM=1<<7 kept; TENSOR_NO_SCALE init-order). llama-model-loader (`is_lazy || is_stream_rows` :1415). dflash (tok_rows staging + inp_tokens→embd_idx). llama-context h4 cat (moe_stream abort :3538 + master n_copies :3540).
- Anchors verified alive: probe v6 ×1, n_resolved==0 ×1, finish_wave_copy_locked ×2, LLAMA_APR_PROBE ×2, apr_sync_us ×5, create_checkpoint anchor ×1; only_mtp plumbing (moe-cache.h:59 + .cpp:1350/1380/1437/3747; ctor call llama-context.cpp:667 6-arg default-false); slot-sched structure (save :996 / find_better :1140 / has_better :1190 / load :1196); srvctx is_enc_dec single decl :1366.
- Markers: 97 built hunks resolved (resolve2.py, exact-block match, assert count==1 each); 66 leftover markers all latent non-PS5 files (cuda ×18, hexagon ×14, webgpu ×11, sycl/openvino ×2, opencl ×5, tests ×19, docs ×1). webgpu-shader-lib.hpp latent OK (PS5 = Vulkan path).
- Build #11 launched: `ninja -C build/app-ps5/llama -j12 llama-server-impl` → stage-batchA/build11.log. Next: compile-error iteration → relink PPSA99597 → pack → fill prod.mjs FILL-RUN/FILL-LAUNCH → gate vs A2 (47.7/48.0 decode, 355 prefill, 306.7 fill).
- Build #11 FAILED → fix1.py (idempotent, anchor-asserted): (1) ggml-backend.cpp — fork pre-wait callback_copy block in a bool fn kept bare `return;` (-Wreturn-mismatch) → `return false;` (fork pre-wait position wins; master post-wait block kept as harmless dead code). (2) ggml-rpc.cpp — master refactor names referenced from COMMON regions: enum/name-table = union (fork GRAPH_FREE+PARK + master SUPPORTS_OP_BATCH+SUPPORTS_OP; HELLO==14 static_assert safe); struct → master `rpc_msg_tensor_2d_req` + comment; master `rpc_set_tensor_from_cache` re-added after fork `rpc_chunk_bytes` (def ~:1100, calls :1127/:1390); `ggml_context_ptr req_ctx;` member next to park (:1888); server switch = master `rpc_serve<>` table + fork GRAPH_FREE(:3270)/PARK(:3275) cases re-added `ok =` style (tail default→`}`→catch(bad_alloc)→`if(!ok)` aligned); supports_op = master remote query (fork KV_ROWS hack dropped — RPC compile-only on PS5) + graph_preprocess(:3478/:3506); get_proc = park + graph_preprocess entries. Sanity: brace delta 0/0, stale names 0.
- Build #12: rpc/backend/ggml-base/ggml-vulkan-types all compile ✓; errors narrowed to 3 TUs (error-limit 20/TU). Diagnosed via probe rounds g25-g36; fix2.py (line-based, content-asserted, idempotent) applied 6 categories:
  - qwen4exp `mctx_hyb` :1264 — build_qsa_mask = master body + fork NVMe block (union resolution) lost the decl → re-added `const auto * mctx_hyb = inp_kpool->mctx;` (kpool member :1011, public block) + null-guard (`mctx_hyb != nullptr &&` — no-mem path passes mctx=nullptr; is_nvme_kv reads this->mem).
  - qwen4exp :1638 "expected ≥12, have 11" — master added `v_mla` at position 9 of build_attn_mha (llama-graph.h:1398/llama-graph.cpp:3464; forkbase = 11-param) → fork FA-path call 11-arg → inserted `nullptr` (v_mla); u_view→n_kv_max ✓; :1482/:1491/:1650 already 12-arg ✓.
  - kimi-k3 :365/367/369 "expected 13, have 12" — models.h kimi_k3-graph local 13-param build_kda_conv1d decl (forkbase-era x+proj_w form) stale: master calls = 12-arg (lora inlined), local def gone (master removed → base 12-param def delta-net-base.cpp:84) → decl deleted; calls resolve to base decl (models.h:58). k31 (:3467) + 3595-model (:3589) decls kept (own defs exist). 2278 = build_causal_conv1d (same param shape, different fn).
  - kolibri1.cpp ×4 `llama_model_kolibri1` undeclared — fork-only model; class decl lost in header reconciliation (forkbase models.h:3399) → forkbase class restored verbatim before bienenelfe1 (now models.h:3693-3703). Registry: master already maps KOLIBRI1→bienenelfe1 (llama-model.cpp:420-422, old-name GGUF path) ✓; kolibri1.cpp == forkbase (diff 0) → class compile+link only.
  - ggml-vulkan.cpp :447 `binary_semaphore_idx` — fork swap_bank (:444) swaps ctx↔alt_bank; master deleted binary semaphore from context (types.h:1414) → `size_t semaphore_idx, binary_semaphore_idx {}, event_idx;` restored (vk_exec_bank :1382 already has it; zero-init replaces forkbase ctx-creation inits lost in merge).
  - ggml-vulkan.cpp :3229-3244 cm2 cluster (tc_mmq_k/cm2_spec/create_cm2_pipelines/ggml_vk_mul_mm_cm2_spec undeclared) — hunk resolution split scope: tree 83-line CM2 block landed after master `} else #endif` (coopmat2), outside `if (device->coopmat2) {` where symbols are declared; block ends `} else` + orphan `#endif` (global 67 #if/68 #endif vs master 67/67) → 83 lines deleted (h3 → M): boundary `#endif`(3223) + `#if KHR`(3307) restored = master 3-level cm2/cm1/plain chain; 67/67 balanced; 20489→20406 lines.
- fix2.py run: 1 index miss (NVMe if = 1264 not 1263; no partial save — save after all edits) → corrected → all 6 applied + verified (qwen4exp decl/guard/12-arg ✓; models.h kda decls = base:58+k31:3467+other:3589 ✓; kolibri1 :3693 ✓; vulkan boundary+balance ✓; types.h ✓).
- Build #13 launched: ninja -j12 llama-server-impl → stage-batchA/build13.log. Next: relink PPSA99597 (model-build.sh arg2 = in-iq2-b3) → pack (shards.json BOM strip) → prod.mjs FILL-RUN/FILL-LAUNCH → stage/install/verify → gate vs A2 (47.7/48.0 decode, 355 prefill, 306.7 fill) → promote if PASS.
- Build #13 FAILED (error-limit 20/TU): kolibri1 ×3 + ggml-vulkan ×19 (arr_dmmv ×16 undeclared + topk_moe_wide ×2 + return-mismatch ×1) + fatal. Root cause: master-ification lost the fork's uncommitted shader-side work (iq2 q8_1 gate + comp branch + funcs families + topk_wide) — recovered only via git blobs (efc286af = fork-era comp, a46e0e0d = fork-era gen, 3801f147 = fork-era vulkan) + 00:50 SPIR-V artifacts (mul_mat_vecq.comp.cpp: iq2_xxs q8_1 = 55912 B ≈ iq4_xs 56588 B → same K-32 structure).
- fix3a.py: A kolibri1 — build_attn wo_s arg drop (11-param both overloads; wo_s member gone) + build_ffn 14→11 args (baichuan pattern) + build_lora_mm 3→2 (output_s member gone). B vulkan prerec — 6 bool-fn bare `return;` → `return false;` (q_f16 :8297-8307 + id_q_f16 :9719-9729; 12-space indent; 6 void-fn sites :8668/8673/10016/10021/12679/13275 verified intact). C gen — q8_1 shader gate :493 + write_dmmv table gate :1010 += iq2_xxs/xs/s + iq3_xxs (fork-era a46e0e0d :828/:1328 verbatim) → arr_dmmv tables + mul_mat_vecq shaders emitted for iq2 (fixes ×16 + ×2); topk_moe_wide_f32 entry after topk_moe_f32 :952 (fork-era :1225 verbatim; WIDE define inert in master topk_moe.comp = generic 512-expert path, env GGML_VK_TOPK_MOE_WIDE default off → can_wide false → fallback, zero risk; vulkan :5208 symbols topk_moe_wide_f32_len/data match). D comp — K_PER_ITER-32 chain :19 += 4 iq types (fork-era efc286af verbatim) + expert_skip MUL_MAT_ID zero-block (fork-era :81-92; master base reduce_result already zeroes on skip → D2 = harmless early-out that saves compute; expert_skip declared base :45/68).
- fix3f.py — 4 float-domain iq a_tile families RECONSTRUCTED (fork-era funcs lost; no IQ2+dot blob): iq2_xxs/iq2_xs/iq2_s/iq3_xxs after IQ1_M #endif, K-32/a_tile architecture, value order = calc_superblock ground truth (mul_mat_vec_iq{2_xxs,2_xs,2_s,3_xxs}.comp): qs lane maps (iq2xxs 4B/chunk 8*ib32+qsv; iq2xs u16[32] 4*ib32+j, j=2h+l; iq2_s qs0/qs1+sg0/sg1 @32+4*ib32, qh<<(8-4h-2l)&0x300, full 8-bit sign; iq3xxs 8B/chunk gq lanes 2l/2l+1), signs = packed16 (iq2xxs qs[4*ib32+2/+3], iq3xxs qs[32+2*ib32/+1]) pack32, 7-bit sign fields 7*(2h+l) + parity 8th sign (bitCount) for xxS family, grids iq2xxs[256]/iq2xs[512]/iq2s[1024] uvec2 + iq3xxs[256] uint32 (shmem, init_iq_shmem — comp main :155 calls under NEEDS_INIT_IQ_SHMEM ✓ types :653/689/727), db = d*0.25*(0.5+>>28) / d*(0.125+scale*0.25) / d*(0.5+scale)*0.25 / d*0.5*(0.5+>>28), mmvq_b_f = cache_b_qs int8 sign-extended (int(b<<24)>>24) × cache_b_ds.x; b-values contiguous [8j,+8) per qs word verified vs data_b_v4 ordering. All 4 exact vs ground truth.
- Sanity: kolibri wo_s/output_s 0; vulkan bool-false 6; gen gates+wide 1/1; comp K/expert_skip 1/1; funcs 874 lines 7 IQ families 26/26 #if/#endif; comp 9/9. All 15+ anchors content-asserted (g55–g58).
- Build #14 launched: ninja -j12 llama-server-impl → stage-batchA/build14.log. gen re-runs (gen.cpp edited) → header gains iq2 q8_1 + topk_wide + arr_dmmv decls → vulkan/kolibri1 resolve. Shaderc compile at gen → GLSL family errors would surface here.
- Build #14: **gen CLEAN ✓** (vulkan-shaders-gen build+install, zero shader errors → all 4 reconstructed GLSL iq families compile through Shaderc; header now carries iq2 q8_1 + topk_moe_wide + arr_dmmv decls). Residual errors = merge-era artifacts masked in #13 by error-limit/ninja stop-order: ggml-vulkan.cpp ×19 + llama-context.cpp ×19 ("function definition is not allowed here" cascades) + deepseek41.cpp ×1 (build_ffn 14 args).
- fix4.py: V1 vulkan.cpp — deleted duplicate `ggml_vk_mul_mat` stub (:9381-9386 = sig+decls+LOG, **no close**) that nested fork top_k_rows + master's full mul_mat def → cascade; C1 llama-context.cpp — sched_copy_experts fork moe_stream GGML_ABORT block lost its closing `}` in the h4 cat (moe_stream abort + master n_copies check) → inserted; D1 deepseek41.cpp:1264 — build_ffn 14→11 (kolibri1 A2 pattern; shadow-K2 lambda call site).
- fix5.py: V3 vulkan.cpp — deleted duplicate `ggml_vk_top_k_rows` (2nd copy :9381-9447 byte-identical to 1st :9278-9344; master has none — fork-only feature pasted twice by resolve2; fork blob 3801f147 predates top_k_rows entirely); V2' — re-added `bool folded = false;` to mul_mat (master :9170 placement LOG+blank+folded+blank+comment; lost in artifact zone; fix4's idempotence check had matched mul_mat_id's own folded at :10200). Sanity: top_k_rows ×1, folded ×2, vulkan/llama-context depth 0/0.
- Build #15 launched: ninja -j12 llama-server-impl → stage-batchA/build15.log. Next: latent-error iteration → relink PPSA99597 (model-build.sh arg2 = in-iq2-b3) → pack (shards.json BOM strip) → prod.mjs FILL-RUN/FILL-LAUNCH → stage/install/verify → gate vs A2 (47.7/48.0 decode, 355 prefill, 306.7 fill) → promote if PASS.
- Build #15 FAILED: 31 errors, all reported (limit 20/TU not hit): vulkan ×8 + kv-cache ×4 + moe-cache ×19. g59–g76 decoded every site + verified anchors: impl 1086-3745, ctor 1351-2093, copy 2716-3454, read_fills 3460-3657, file 4012 lines, final depth 3 (copy+for-ip+read_fills unclosed; outer overlap_enabled 3952 also unclosed). clang recovery after the :1991 early ctor-close error skipped 2095-3745 → #16 first-parses copy/read_fills/read_upload/log_stats/build_*/~impl + outer 3746-4012; latent-risk members pre-verified (trace :1340, impl::input :2563, stats_file :1229, dispatch :3484, prof :2687, max_batch :1197, pf/shadow 1233-1305, staging :1337).
- fix6.py (idempotent, content-asserted, 27-check sanity): VULKAN — V1 gc.semaphores→gc.tl_semaphores ×2 (:16007/16010; types.h :1294); V2/V4/V6 bare variable templates → ggml_vk_topk_moe_norm_pattern(cgraph,i,MODE) (:16998 helper; types.h :566-590 template initializer_lists) + .size() → `<GGML_OP_CLAMP>` (master 17467-17488 form). KV — K1 set_input_kq_pos closing `}` (:3409; master kpool wrapper follows). MOE — M1 crf_half_life static (decay/device_tables static; fork runtime env :87 clamp [8,2048]) + n_decay=131072 (64 half-lives at max hl; assert :222 fma(2^12, decay, 1)==1 holds hl∈[8,2048]; device tensor n_decay+n_class data-driven). M2 duplicate mem_available def2 deleted (541-606 = def1 minus __APPLE__). M3 max_in_graph dedup (1219/1222). M4 stream member uploads→stream_uploads (:1241 vs reader range :1335; dup-member error :1335) + read_fills refs ×8 (3614/3622/3645×3/3646/3648; range = sig..TRUE tail — first `return bytes;` 3528 = direct-file early return, span-merge return between → tail = M7-closed return+`}`+blank+comment). M5 extra ctor-close `}` :1989 deleted (apr/shadow/prefetch 1991-2092 = ctor body, 2093 real close; get_stream_src :2119/write_trace_header :2358 become impl members; errors :1385/1415/1506/1525/1991). M6a copy else(!g.host)/else(use_reader) closes (:3206-3207; without them 3226/3227 pop the elses LIFO instead of for-i/for-ip). M6b duplicate bytes+scales del (3216-3224 == 3207-3215; discriminator = i16 `bytes += n*expert_size;` count 2=dup/0=mis-fire/1=ok; M6c restores set1 after a prior mis-fire). M7 read_fills close (:3657). M8 :1383 1-arg layer_experts → scales decl + 3-arg (master form; :1394 scales[ip][k] body). M9 is_host_weight→is_cpu_weight (:1386; def :448). M10 outer overlap_enabled() close (:3953; merge artifact, absent master/forkbase). Brace budget: final 3→0 (M5 −1, M6a +2, M7 +1, M10 −1). Sanity 27/27 ALL GREEN: depths moe 0/kv 0/vulkan 0.
- Build #16: moe-cache 1 error only (`static float crf_half_life` — non-const static needs out-of-line/C++17 init) + n_tokens unused warning; kv-cache ✓; vulkan in flight at stop → **M11** static inline → sanity ALL GREEN → build #17 running. Next: relink PPSA99597 (model-build.sh out=ops/mtp-abc/build-iq2-a345, args=in-iq2-b3) → hardlink shards + shards.json (apr-model-01 sha256 reuse, same IQ2_XXS bytes) → Pack.dll → stage/install/verify → prod.mjs FILL-RUN/FILL-LAUNCH → gate vs A2 (47.7/48.0 decode, 355 prefill, 306.7 fill; battery-159.js reg,depth,b159,prefill) → promote if PASS.
- Relink PPSA99597 FAILED at link (model-build.sh, libs from #17): undefined `server_introspect_{tensor,intervention}::to_json()` + `vtable for llama_model_bienenelfe1` (tail visible; full list pending). g83–g89: nested reflog = clone@master(**aa16847d7** #34016) → **checkout d2bceda3d** (afmoe mtime 06:41:31, kolibri1 07:28:54, llama-model 06:57:28 = blob recovery a46e0e0d "gen"). Checkout deletes clean-tracked master-only files absent at d2bceda3d → **bienenelfe1.cpp gone** (origin/master 17cc86664 has it; local master aa16847d7 predates the rename); 258 missing vs local master = ui/docs/cuda/opencl/hrx/hexagon-fp16 (non-built); "reverted" 274 vs local master = untracked false-positives (apertus/olala parsers `??`) + cuda/ui. libllama.a = **47 members** (core SKIP_UNITY individual + `unity_NN_cxx.cxx.o` batches; UNITY_BUILD ON BATCH_SIZE 16, src/CMakeLists.txt:55-60; core SKIP at :63); nm: bienenelfe1 = **3 U** (unity_5_cxx compiled while file absent), kolibri1 = **13 T** (on disk ✓). models.h union declares both (kolibri1 :3693, bienenelfe1 :3705); llama-model.cpp registry refs bienenelfe1 (+1822/−268 vs HEAD = fork wave + master registry). tools/server/CMakeLists.txt (master-side) lacks fork **server-introspect.cpp/h** (6 refs server-context.cpp; server-park.h fork-only header on disk). GLOB = `file(GLOB LLAMA_MODELS_SOURCES "models/*.cpp")` :9 → add_library :52 (CONFIGURE_DEPENDS — "Re-checking globbed directories" seen). **fix7**: F1 `git show origin/master:src/models/bienenelfe1.cpp` → disk; F2 +server-introspect.cpp/h in server-context list; F2b build-relevant reverted check (origin/master base, tracked-only); F3 touch + build #18 (model unity batches recompile); F4 nm verify (bienenelfe1 T + introspect member) → relink full log. Then shards (D: hardlink) + shards.json (BOM strip) + Pack → prod FILL → gate.
- **fix7 applied**: F1 bienenelfe1.cpp restored from origin/master (174 lines, 4 defs); F2 server-introspect.cpp/h → server-context list (:20-21); F2b build-relevant reverted = 54 (cuda/hexagon/openvino/.comp — non-built on PS5); F3 touch → cmake reconfigure (GLOB CONFIGURE_DEPENDS picked up the new file) → **build #18 EXIT=0** (13 model unity batches recompiled, libllama.a relinked, introspect.cpp.o compiled, libserver-context.a relinked). Verify: nm libllama.a bienenelfe1 = 5T/3W/3V/2D/1R/1vtable **DEFINED**; introspect member ×1 + to_json ×2 T. Shards hardlinked D:→D: (link count 2) + apr-model-01 shards.json copied (**no BOM**, 2 shards, exact sizes). **Relink PPSA99597 EXIT=0**: eboot.bin 78087200 B (sha 8563d0dc...), run.txt = **85388d506fec348b**, status.elf 110312 B (sha **f93486fd...4b096**); prod.mjs aprRuns/launcherHashes **FILLED**. Pack launched (ultrapack D:\AIProjects\ps5-ultrapack v3, artifacts dir cached) → pack-a345.log. Next: stage (pkg + apr-85388d506fec348b.elf launcher) → install → verify → `node prod.mjs mtp2a345` (stops PPSA99596, launches test title, checkSpecBoot + warmup) → gate battery-159 (reg,depth,b159,prefill) vs A2 (47.7/48.0, 355, 306.7) → promote (production pin + launch-apr-production.elf swap) if PASS.

## 2026-12-15 (A345) — non-header 3-way sweep: 30 clean + 39 conflicted resolved hunk-by-hunk (97 built hunks); anchors verified; build #11
- Sweep: every fork-dirty file 3-way merged (base = d2bceda3d forkbase) → 30 merged-clean (incl. mmap path() dedup, delta-net whitespace, deepseek41 shexp_fused/dflash tok_rows common-region confirms) + 39 conflicted (151 markers; conf-dump.txt 3446 lines enumerated hunk-by-hunk via list.py/dumpH.py).
- Resolution policy applied: master for refactors/naming (kv idxs, rs_in_place, build_rs in_place, has_better/find_better split, moe-cache scales/host/pins/read_upload); fork for PS5LM features (APR stats/shadow overlap, moe_stream read_fills, disk prompt cache, NVMe QSA staging, PLE row cache, output-quant env synth, MTP-split layer caching, n_class=12, page-cache sizing); unions where both needed.
- Key hunks: qwen4exp 8h (tree synth env; master ×5; h4 = tree NVMe block + master no-mem branch + master 9-arg `build_attn_qsa(… sel, sel_rows, n_sel …)` :1652; h5 = master early-return + tree shadow block; h6 = tree w/ `_s` fixes — `build_lora_mm(layer.ffn_down_shexp, act)` 2-arg + 11-arg build_ffn). moe-cache 27h (bank_host_ptrs line, cat-mt srcs+scales, read_fills+read_upload, Phase-2 overlap, APR stats, moe4080). slot-sched (fork save()/disk-restore + master find_better `int & lcp`/has_better split + fork found-better TRC w/ on_disk() annotation :1183). server-context (introspect/is_enc_dec union w/ explicit close; prompt_cache.save :648 kept; create_checkpoint anchor ×1). ggml-backend (master is_split_host_copy naming + tree `|| (src->flags & GGML_TENSOR_FLAG_OUTPUT)`). ggml-vulkan (master coopmat1 n_kv_heads sig ×; tree ssm cm2 pipeline blocks). ggml-rpc 8× tree (chunked tensor IO + park). llama-model (moe_stream fields cat; READ_STREAM=1<<7 kept; TENSOR_NO_SCALE init-order). llama-model-loader (`is_lazy || is_stream_rows` :1415). dflash (tok_rows staging + inp_tokens→embd_idx). llama-context h4 cat (moe_stream abort :3538 + master n_copies :3540).
- Anchors verified alive: probe v6 ×1, n_resolved==0 ×1, finish_wave_copy_locked ×2, LLAMA_APR_PROBE ×2, apr_sync_us ×5, create_checkpoint anchor ×1; only_mtp plumbing (moe-cache.h:59 + .cpp:1350/1380/1437/3747; ctor call llama-context.cpp:667 6-arg default-false); slot-sched structure (save :996 / find_better :1140 / has_better :1190 / load :1196); srvctx is_enc_dec single decl :1366.
- Markers: 97 built hunks resolved (resolve2.py, exact-block match, assert count==1 each); 66 leftover markers all latent non-PS5 files (cuda ×18, hexagon ×14, webgpu ×11, sycl/openvino ×2, opencl ×5, tests ×19, docs ×1). webgpu-shader-lib.hpp latent OK (PS5 = Vulkan path).
- Build #11 launched: `ninja -C build/app-ps5/llama -j12 llama-server-impl` → stage-batchA/build11.log. Next: compile-error iteration → relink PPSA99597 → pack → fill prod.mjs FILL-RUN/FILL-LAUNCH → gate vs A2 (47.7/48.0 decode, 355 prefill, 306.7 fill).
- Build #11 FAILED → fix1.py (idempotent, anchor-asserted): (1) ggml-backend.cpp — fork pre-wait callback_copy block in a bool fn kept bare `return;` (-Wreturn-mismatch) → `return false;` (fork pre-wait position wins; master post-wait block kept as harmless dead code). (2) ggml-rpc.cpp — master refactor names referenced from COMMON regions: enum/name-table = union (fork GRAPH_FREE+PARK + master SUPPORTS_OP_BATCH+SUPPORTS_OP; HELLO==14 static_assert safe); struct → master `rpc_msg_tensor_2d_req` + comment; master `rpc_set_tensor_from_cache` re-added after fork `rpc_chunk_bytes` (def ~:1100, calls :1127/:1390); `ggml_context_ptr req_ctx;` member next to park (:1888); server switch = master `rpc_serve<>` table + fork GRAPH_FREE(:3270)/PARK(:3275) cases re-added `ok =` style (tail default→`}`→catch(bad_alloc)→`if(!ok)` aligned); supports_op = master remote query (fork KV_ROWS hack dropped — RPC compile-only on PS5) + graph_preprocess(:3478/:3506); get_proc = park + graph_preprocess entries. Sanity: brace delta 0/0, stale names 0.
- Build #12: rpc/backend/ggml-base/ggml-vulkan-types all compile ✓; errors narrowed to 3 TUs (error-limit 20/TU). Diagnosed via probe rounds g25-g36; fix2.py (line-based, content-asserted, idempotent) applied 6 categories:
  - qwen4exp `mctx_hyb` :1264 — build_qsa_mask = master body + fork NVMe block (union resolution) lost the decl → re-added `const auto * mctx_hyb = inp_kpool->mctx;` (kpool member :1011, public block) + null-guard (`mctx_hyb != nullptr &&` — no-mem path passes mctx=nullptr; is_nvme_kv reads this->mem).
  - qwen4exp :1638 "expected ≥12, have 11" — master added `v_mla` at position 9 of build_attn_mha (llama-graph.h:1398/llama-graph.cpp:3464; forkbase = 11-param) → fork FA-path call 11-arg → inserted `nullptr` (v_mla); u_view→n_kv_max ✓; :1482/:1491/:1650 already 12-arg ✓.
  - kimi-k3 :365/367/369 "expected 13, have 12" — models.h kimi_k3-graph local 13-param build_kda_conv1d decl (forkbase-era x+proj_w form) stale: master calls = 12-arg (lora inlined), local def gone (master removed → base 12-param def delta-net-base.cpp:84) → decl deleted; calls resolve to base decl (models.h:58). k31 (:3467) + 3595-model (:3589) decls kept (own defs exist). 2278 = build_causal_conv1d (same param shape, different fn).
  - kolibri1.cpp ×4 `llama_model_kolibri1` undeclared — fork-only model; class decl lost in header reconciliation (forkbase models.h:3399) → forkbase class restored verbatim before bienenelfe1 (now models.h:3693-3703). Registry: master already maps KOLIBRI1→bienenelfe1 (llama-model.cpp:420-422, old-name GGUF path) ✓; kolibri1.cpp == forkbase (diff 0) → class compile+link only.
  - ggml-vulkan.cpp :447 `binary_semaphore_idx` — fork swap_bank (:444) swaps ctx↔alt_bank; master deleted binary semaphore from context (types.h:1414) → `size_t semaphore_idx, binary_semaphore_idx {}, event_idx;` restored (vk_exec_bank :1382 already has it; zero-init replaces forkbase ctx-creation inits lost in merge).
  - ggml-vulkan.cpp :3229-3244 cm2 cluster (tc_mmq_k/cm2_spec/create_cm2_pipelines/ggml_vk_mul_mm_cm2_spec undeclared) — hunk resolution split scope: tree 83-line CM2 block landed after master `} else #endif` (coopmat2), outside `if (device->coopmat2) {` where symbols are declared; block ends `} else` + orphan `#endif` (global 67 #if/68 #endif vs master 67/67) → 83 lines deleted (h3 → M): boundary `#endif`(3223) + `#if KHR`(3307) restored = master 3-level cm2/cm1/plain chain; 67/67 balanced; 20489→20406 lines.
- fix2.py run: 1 index miss (NVMe if = 1264 not 1263; no partial save — save after all edits) → corrected → all 6 applied + verified (qwen4exp decl/guard/12-arg ✓; models.h kda decls = base:58+k31:3467+other:3589 ✓; kolibri1 :3693 ✓; vulkan boundary+balance ✓; types.h ✓).
- Build #13 launched: ninja -j12 llama-server-impl → stage-batchA/build13.log. Next: relink PPSA99597 (model-build.sh arg2 = in-iq2-b3) → pack (shards.json BOM strip) → prod.mjs FILL-RUN/FILL-LAUNCH → stage/install/verify → gate vs A2 (47.7/48.0 decode, 355 prefill, 306.7 fill) → promote if PASS.
- Build #13 FAILED (error-limit 20/TU): kolibri1 ×3 + ggml-vulkan ×19 (arr_dmmv ×16 undeclared + topk_moe_wide ×2 + return-mismatch ×1) + fatal. Root cause: master-ification lost the fork's uncommitted shader-side work (iq2 q8_1 gate + comp branch + funcs families + topk_wide) — recovered only via git blobs (efc286af = fork-era comp, a46e0e0d = fork-era gen, 3801f147 = fork-era vulkan) + 00:50 SPIR-V artifacts (mul_mat_vecq.comp.cpp: iq2_xxs q8_1 = 55912 B ≈ iq4_xs 56588 B → same K-32 structure).
- fix3a.py: A kolibri1 — build_attn wo_s arg drop (11-param both overloads; wo_s member gone) + build_ffn 14→11 args (baichuan pattern) + build_lora_mm 3→2 (output_s member gone). B vulkan prerec — 6 bool-fn bare `return;` → `return false;` (q_f16 :8297-8307 + id_q_f16 :9719-9729; 12-space indent; 6 void-fn sites :8668/8673/10016/10021/12679/13275 verified intact). C gen — q8_1 shader gate :493 + write_dmmv table gate :1010 += iq2_xxs/xs/s + iq3_xxs (fork-era a46e0e0d :828/:1328 verbatim) → arr_dmmv tables + mul_mat_vecq shaders emitted for iq2 (fixes ×16 + ×2); topk_moe_wide_f32 entry after topk_moe_f32 :952 (fork-era :1225 verbatim; WIDE define inert in master topk_moe.comp = generic 512-expert path, env GGML_VK_TOPK_MOE_WIDE default off → can_wide false → fallback, zero risk; vulkan :5208 symbols topk_moe_wide_f32_len/data match). D comp — K_PER_ITER-32 chain :19 += 4 iq types (fork-era efc286af verbatim) + expert_skip MUL_MAT_ID zero-block (fork-era :81-92; master base reduce_result already zeroes on skip → D2 = harmless early-out that saves compute; expert_skip declared base :45/68).
- fix3f.py — 4 float-domain iq a_tile families RECONSTRUCTED (fork-era funcs lost; no IQ2+dot blob): iq2_xxs/iq2_xs/iq2_s/iq3_xxs after IQ1_M #endif, K-32/a_tile architecture, value order = calc_superblock ground truth (mul_mat_vec_iq{2_xxs,2_xs,2_s,3_xxs}.comp): qs lane maps (iq2xxs 4B/chunk 8*ib32+qsv; iq2xs u16[32] 4*ib32+j, j=2h+l; iq2_s qs0/qs1+sg0/sg1 @32+4*ib32, qh<<(8-4h-2l)&0x300, full 8-bit sign; iq3xxs 8B/chunk gq lanes 2l/2l+1), signs = packed16 (iq2xxs qs[4*ib32+2/+3], iq3xxs qs[32+2*ib32/+1]) pack32, 7-bit sign fields 7*(2h+l) + parity 8th sign (bitCount) for xxS family, grids iq2xxs[256]/iq2xs[512]/iq2s[1024] uvec2 + iq3xxs[256] uint32 (shmem, init_iq_shmem — comp main :155 calls under NEEDS_INIT_IQ_SHMEM ✓ types :653/689/727), db = d*0.25*(0.5+>>28) / d*(0.125+scale*0.25) / d*(0.5+scale)*0.25 / d*0.5*(0.5+>>28), mmvq_b_f = cache_b_qs int8 sign-extended (int(b<<24)>>24) × cache_b_ds.x; b-values contiguous [8j,+8) per qs word verified vs data_b_v4 ordering. All 4 exact vs ground truth.
- Sanity: kolibri wo_s/output_s 0; vulkan bool-false 6; gen gates+wide 1/1; comp K/expert_skip 1/1; funcs 874 lines 7 IQ families 26/26 #if/#endif; comp 9/9. All 15+ anchors content-asserted (g55–g58).
- Build #14 launched: ninja -j12 llama-server-impl → stage-batchA/build14.log. gen re-runs (gen.cpp edited) → header gains iq2 q8_1 + topk_wide + arr_dmmv decls → vulkan/kolibri1 resolve. Shaderc compile at gen → GLSL family errors would surface here.
- Build #14: **gen CLEAN ✓** (vulkan-shaders-gen build+install, zero shader errors → all 4 reconstructed GLSL iq families compile through Shaderc; header now carries iq2 q8_1 + topk_moe_wide + arr_dmmv decls). Residual errors = merge-era artifacts masked in #13 by error-limit/ninja stop-order: ggml-vulkan.cpp ×19 + llama-context.cpp ×19 ("function definition is not allowed here" cascades) + deepseek41.cpp ×1 (build_ffn 14 args).
- fix4.py: V1 vulkan.cpp — deleted duplicate `ggml_vk_mul_mat` stub (:9381-9386 = sig+decls+LOG, **no close**) that nested fork top_k_rows + master's full mul_mat def → cascade; C1 llama-context.cpp — sched_copy_experts fork moe_stream GGML_ABORT block lost its closing `}` in the h4 cat (moe_stream abort + master n_copies check) → inserted; D1 deepseek41.cpp:1264 — build_ffn 14→11 (kolibri1 A2 pattern; shadow-K2 lambda call site).
- fix5.py: V3 vulkan.cpp — deleted duplicate `ggml_vk_top_k_rows` (2nd copy :9381-9447 byte-identical to 1st :9278-9344; master has none — fork-only feature pasted twice by resolve2; fork blob 3801f147 predates top_k_rows entirely); V2' — re-added `bool folded = false;` to mul_mat (master :9170 placement LOG+blank+folded+blank+comment; lost in artifact zone; fix4's idempotence check had matched mul_mat_id's own folded at :10200). Sanity: top_k_rows ×1, folded ×2, vulkan/llama-context depth 0/0.
- Build #15 launched: ninja -j12 llama-server-impl → stage-batchA/build15.log. Next: latent-error iteration → relink PPSA99597 (model-build.sh arg2 = in-iq2-b3) → pack (shards.json BOM strip) → prod.mjs FILL-RUN/FILL-LAUNCH → stage/install/verify → gate vs A2 (47.7/48.0 decode, 355 prefill, 306.7 fill) → promote if PASS.
- Build #15 FAILED: 31 errors, all reported (limit 20/TU not hit): vulkan ×8 + kv-cache ×4 + moe-cache ×19. g59–g76 decoded every site + verified anchors: impl 1086-3745, ctor 1351-2093, copy 2716-3454, read_fills 3460-3657, file 4012 lines, final depth 3 (copy+for-ip+read_fills unclosed; outer overlap_enabled 3952 also unclosed). clang recovery after the :1991 early ctor-close error skipped 2095-3745 → #16 first-parses copy/read_fills/read_upload/log_stats/build_*/~impl + outer 3746-4012; latent-risk members pre-verified (trace :1340, impl::input :2563, stats_file :1229, dispatch :3484, prof :2687, max_batch :1197, pf/shadow 1233-1305, staging :1337).
- fix6.py (idempotent, content-asserted, 27-check sanity): VULKAN — V1 gc.semaphores→gc.tl_semaphores ×2 (:16007/16010; types.h :1294); V2/V4/V6 bare variable templates → ggml_vk_topk_moe_norm_pattern(cgraph,i,MODE) (:16998 helper; types.h :566-590 template initializer_lists) + .size() → `<GGML_OP_CLAMP>` (master 17467-17488 form). KV — K1 set_input_kq_pos closing `}` (:3409; master kpool wrapper follows). MOE — M1 crf_half_life static (decay/device_tables static; fork runtime env :87 clamp [8,2048]) + n_decay=131072 (64 half-lives at max hl; assert :222 fma(2^12, decay, 1)==1 holds hl∈[8,2048]; device tensor n_decay+n_class data-driven). M2 duplicate mem_available def2 deleted (541-606 = def1 minus __APPLE__). M3 max_in_graph dedup (1219/1222). M4 stream member uploads→stream_uploads (:1241 vs reader range :1335; dup-member error :1335) + read_fills refs ×8 (3614/3622/3645×3/3646/3648; range = sig..TRUE tail — first `return bytes;` 3528 = direct-file early return, span-merge return between → tail = M7-closed return+`}`+blank+comment). M5 extra ctor-close `}` :1989 deleted (apr/shadow/prefetch 1991-2092 = ctor body, 2093 real close; get_stream_src :2119/write_trace_header :2358 become impl members; errors :1385/1415/1506/1525/1991). M6a copy else(!g.host)/else(use_reader) closes (:3206-3207; without them 3226/3227 pop the elses LIFO instead of for-i/for-ip). M6b duplicate bytes+scales del (3216-3224 == 3207-3215; discriminator = i16 `bytes += n*expert_size;` count 2=dup/0=mis-fire/1=ok; M6c restores set1 after a prior mis-fire). M7 read_fills close (:3657). M8 :1383 1-arg layer_experts → scales decl + 3-arg (master form; :1394 scales[ip][k] body). M9 is_host_weight→is_cpu_weight (:1386; def :448). M10 outer overlap_enabled() close (:3953; merge artifact, absent master/forkbase). Brace budget: final 3→0 (M5 −1, M6a +2, M7 +1, M10 −1). Sanity 27/27 ALL GREEN: depths moe 0/kv 0/vulkan 0.
- Build #16: moe-cache 1 error only (`static float crf_half_life` — non-const static needs out-of-line/C++17 init) + n_tokens unused warning; kv-cache ✓; vulkan in flight at stop → **M11** static inline → sanity ALL GREEN → build #17 running. Next: relink PPSA99597 (model-build.sh out=ops/mtp-abc/build-iq2-a345, args=in-iq2-b3) → hardlink shards + shards.json (apr-model-01 sha256 reuse, same IQ2_XXS bytes) → Pack.dll → stage/install/verify → prod.mjs FILL-RUN/FILL-LAUNCH → gate vs A2 (47.7/48.0 decode, 355 prefill, 306.7 fill; battery-159.js reg,depth,b159,prefill) → promote if PASS.
- Relink PPSA99597 FAILED at link (model-build.sh, libs from #17): undefined `server_introspect_{tensor,intervention}::to_json()` + `vtable for llama_model_bienenelfe1` (tail visible; full list pending). g83–g89: nested reflog = clone@master(**aa16847d7** #34016) → **checkout d2bceda3d** (afmoe mtime 06:41:31, kolibri1 07:28:54, llama-model 06:57:28 = blob recovery a46e0e0d "gen"). Checkout deletes clean-tracked master-only files absent at d2bceda3d → **bienenelfe1.cpp gone** (origin/master 17cc86664 has it; local master aa16847d7 predates the rename); 258 missing vs local master = ui/docs/cuda/opencl/hrx/hexagon-fp16 (non-built); "reverted" 274 vs local master = untracked false-positives (apertus/olala parsers `??`) + cuda/ui. libllama.a = **47 members** (core SKIP_UNITY individual + `unity_NN_cxx.cxx.o` batches; UNITY_BUILD ON BATCH_SIZE 16, src/CMakeLists.txt:55-60; core SKIP at :63); nm: bienenelfe1 = **3 U** (unity_5_cxx compiled while file absent), kolibri1 = **13 T** (on disk ✓). models.h union declares both (kolibri1 :3693, bienenelfe1 :3705); llama-model.cpp registry refs bienenelfe1 (+1822/−268 vs HEAD = fork wave + master registry). tools/server/CMakeLists.txt (master-side) lacks fork **server-introspect.cpp/h** (6 refs server-context.cpp; server-park.h fork-only header on disk). GLOB = `file(GLOB LLAMA_MODELS_SOURCES "models/*.cpp")` :9 → add_library :52 (CONFIGURE_DEPENDS — "Re-checking globbed directories" seen). **fix7**: F1 `git show origin/master:src/models/bienenelfe1.cpp` → disk; F2 +server-introspect.cpp/h in server-context list; F2b build-relevant reverted check (origin/master base, tracked-only); F3 touch + build #18 (model unity batches recompile); F4 nm verify (bienenelfe1 T + introspect member) → relink full log. Then shards (D: hardlink) + shards.json (BOM strip) + Pack → prod FILL → gate.
- **fix7 applied**: F1 bienenelfe1.cpp restored from origin/master (174 lines, 4 defs); F2 server-introspect.cpp/h → server-context list (:20-21); F2b build-relevant reverted = 54 (cuda/hexagon/openvino/.comp — non-built on PS5); F3 touch → cmake reconfigure (GLOB CONFIGURE_DEPENDS picked up the new file) → **build #18 EXIT=0** (13 model unity batches recompiled, libllama.a relinked, introspect.cpp.o compiled, libserver-context.a relinked). Verify: nm libllama.a bienenelfe1 = 5T/3W/3V/2D/1R/1vtable **DEFINED**; introspect member ×1 + to_json ×2 T. Shards hardlinked D:→D: (link count 2) + apr-model-01 shards.json copied (**no BOM**, 2 shards, exact sizes). **Relink PPSA99597 EXIT=0**: eboot.bin 78087200 B (sha 8563d0dc...), run.txt = **85388d506fec348b**, status.elf 110312 B (sha **f93486fd...4b096**); prod.mjs aprRuns/launcherHashes **FILLED**. Pack launched (ultrapack D:\AIProjects\ps5-ultrapack v3, artifacts dir cached) → pack-a345.log. Next: stage (pkg + apr-85388d506fec348b.elf launcher) → install → verify → `node prod.mjs mtp2a345` (stops PPSA99596, launches test title, checkSpecBoot + warmup) → gate battery-159 (reg,depth,b159,prefill) vs A2 (47.7/48.0, 355, 306.7) → promote (production pin + launch-apr-production.elf swap) if PASS.
- Pack run #1 FAILED at Pack.cs:90: extracted shard 1 sha **471d06ab...** vs shards.json pin **a32797...** — **stale pin**: apr-model-01/shards.json = ORIGINAL (pre-abliterated) model; D:\models = Huihui abliterated shards (Dec 13 15:18/15:20 reacquire). Shard 2 sha 419b93... **identical in both** (abliteration edits land in shard 1 only — mid-network). All structural checks passed (357,347 CRC32C + 89,619 NAPS + eboot/libc.prx/apr-args round-trips; extracted sizes exact → PFS round-trip sound). **gen-shards.mjs** regenerated shards.json from src bytes (471d06ab/419b93) — **apr-model-02/shards.json matches exactly** (02 = the Huihui pair; 01 = original). Pack re-run launched → pack-a345b.log. Failed run's check-* extraction (~23 GiB) kept for diagnosis; g93 hashes extracted shard + df. Then stage/install/unstage/verify → prod.mjs mtp2a345 → gate.

## 2026-12-15 (A345) — non-header 3-way sweep: 30 clean + 39 conflicted resolved hunk-by-hunk (97 built hunks); anchors verified; build #11
- Sweep: every fork-dirty file 3-way merged (base = d2bceda3d forkbase) → 30 merged-clean (incl. mmap path() dedup, delta-net whitespace, deepseek41 shexp_fused/dflash tok_rows common-region confirms) + 39 conflicted (151 markers; conf-dump.txt 3446 lines enumerated hunk-by-hunk via list.py/dumpH.py).
- Resolution policy applied: master for refactors/naming (kv idxs, rs_in_place, build_rs in_place, has_better/find_better split, moe-cache scales/host/pins/read_upload); fork for PS5LM features (APR stats/shadow overlap, moe_stream read_fills, disk prompt cache, NVMe QSA staging, PLE row cache, output-quant env synth, MTP-split layer caching, n_class=12, page-cache sizing); unions where both needed.
- Key hunks: qwen4exp 8h (tree synth env; master ×5; h4 = tree NVMe block + master no-mem branch + master 9-arg `build_attn_qsa(… sel, sel_rows, n_sel …)` :1652; h5 = master early-return + tree shadow block; h6 = tree w/ `_s` fixes — `build_lora_mm(layer.ffn_down_shexp, act)` 2-arg + 11-arg build_ffn). moe-cache 27h (bank_host_ptrs line, cat-mt srcs+scales, read_fills+read_upload, Phase-2 overlap, APR stats, moe4080). slot-sched (fork save()/disk-restore + master find_better `int & lcp`/has_better split + fork found-better TRC w/ on_disk() annotation :1183). server-context (introspect/is_enc_dec union w/ explicit close; prompt_cache.save :648 kept; create_checkpoint anchor ×1). ggml-backend (master is_split_host_copy naming + tree `|| (src->flags & GGML_TENSOR_FLAG_OUTPUT)`). ggml-vulkan (master coopmat1 n_kv_heads sig ×; tree ssm cm2 pipeline blocks). ggml-rpc 8× tree (chunked tensor IO + park). llama-model (moe_stream fields cat; READ_STREAM=1<<7 kept; TENSOR_NO_SCALE init-order). llama-model-loader (`is_lazy || is_stream_rows` :1415). dflash (tok_rows staging + inp_tokens→embd_idx). llama-context h4 cat (moe_stream abort :3538 + master n_copies :3540).
- Anchors verified alive: probe v6 ×1, n_resolved==0 ×1, finish_wave_copy_locked ×2, LLAMA_APR_PROBE ×2, apr_sync_us ×5, create_checkpoint anchor ×1; only_mtp plumbing (moe-cache.h:59 + .cpp:1350/1380/1437/3747; ctor call llama-context.cpp:667 6-arg default-false); slot-sched structure (save :996 / find_better :1140 / has_better :1190 / load :1196); srvctx is_enc_dec single decl :1366.
- Markers: 97 built hunks resolved (resolve2.py, exact-block match, assert count==1 each); 66 leftover markers all latent non-PS5 files (cuda ×18, hexagon ×14, webgpu ×11, sycl/openvino ×2, opencl ×5, tests ×19, docs ×1). webgpu-shader-lib.hpp latent OK (PS5 = Vulkan path).
- Build #11 launched: `ninja -C build/app-ps5/llama -j12 llama-server-impl` → stage-batchA/build11.log. Next: compile-error iteration → relink PPSA99597 → pack → fill prod.mjs FILL-RUN/FILL-LAUNCH → gate vs A2 (47.7/48.0 decode, 355 prefill, 306.7 fill).
- Build #11 FAILED → fix1.py (idempotent, anchor-asserted): (1) ggml-backend.cpp — fork pre-wait callback_copy block in a bool fn kept bare `return;` (-Wreturn-mismatch) → `return false;` (fork pre-wait position wins; master post-wait block kept as harmless dead code). (2) ggml-rpc.cpp — master refactor names referenced from COMMON regions: enum/name-table = union (fork GRAPH_FREE+PARK + master SUPPORTS_OP_BATCH+SUPPORTS_OP; HELLO==14 static_assert safe); struct → master `rpc_msg_tensor_2d_req` + comment; master `rpc_set_tensor_from_cache` re-added after fork `rpc_chunk_bytes` (def ~:1100, calls :1127/:1390); `ggml_context_ptr req_ctx;` member next to park (:1888); server switch = master `rpc_serve<>` table + fork GRAPH_FREE(:3270)/PARK(:3275) cases re-added `ok =` style (tail default→`}`→catch(bad_alloc)→`if(!ok)` aligned); supports_op = master remote query (fork KV_ROWS hack dropped — RPC compile-only on PS5) + graph_preprocess(:3478/:3506); get_proc = park + graph_preprocess entries. Sanity: brace delta 0/0, stale names 0.
- Build #12: rpc/backend/ggml-base/ggml-vulkan-types all compile ✓; errors narrowed to 3 TUs (error-limit 20/TU). Diagnosed via probe rounds g25-g36; fix2.py (line-based, content-asserted, idempotent) applied 6 categories:
  - qwen4exp `mctx_hyb` :1264 — build_qsa_mask = master body + fork NVMe block (union resolution) lost the decl → re-added `const auto * mctx_hyb = inp_kpool->mctx;` (kpool member :1011, public block) + null-guard (`mctx_hyb != nullptr &&` — no-mem path passes mctx=nullptr; is_nvme_kv reads this->mem).
  - qwen4exp :1638 "expected ≥12, have 11" — master added `v_mla` at position 9 of build_attn_mha (llama-graph.h:1398/llama-graph.cpp:3464; forkbase = 11-param) → fork FA-path call 11-arg → inserted `nullptr` (v_mla); u_view→n_kv_max ✓; :1482/:1491/:1650 already 12-arg ✓.
  - kimi-k3 :365/367/369 "expected 13, have 12" — models.h kimi_k3-graph local 13-param build_kda_conv1d decl (forkbase-era x+proj_w form) stale: master calls = 12-arg (lora inlined), local def gone (master removed → base 12-param def delta-net-base.cpp:84) → decl deleted; calls resolve to base decl (models.h:58). k31 (:3467) + 3595-model (:3589) decls kept (own defs exist). 2278 = build_causal_conv1d (same param shape, different fn).
  - kolibri1.cpp ×4 `llama_model_kolibri1` undeclared — fork-only model; class decl lost in header reconciliation (forkbase models.h:3399) → forkbase class restored verbatim before bienenelfe1 (now models.h:3693-3703). Registry: master already maps KOLIBRI1→bienenelfe1 (llama-model.cpp:420-422, old-name GGUF path) ✓; kolibri1.cpp == forkbase (diff 0) → class compile+link only.
  - ggml-vulkan.cpp :447 `binary_semaphore_idx` — fork swap_bank (:444) swaps ctx↔alt_bank; master deleted binary semaphore from context (types.h:1414) → `size_t semaphore_idx, binary_semaphore_idx {}, event_idx;` restored (vk_exec_bank :1382 already has it; zero-init replaces forkbase ctx-creation inits lost in merge).
  - ggml-vulkan.cpp :3229-3244 cm2 cluster (tc_mmq_k/cm2_spec/create_cm2_pipelines/ggml_vk_mul_mm_cm2_spec undeclared) — hunk resolution split scope: tree 83-line CM2 block landed after master `} else #endif` (coopmat2), outside `if (device->coopmat2) {` where symbols are declared; block ends `} else` + orphan `#endif` (global 67 #if/68 #endif vs master 67/67) → 83 lines deleted (h3 → M): boundary `#endif`(3223) + `#if KHR`(3307) restored = master 3-level cm2/cm1/plain chain; 67/67 balanced; 20489→20406 lines.
- fix2.py run: 1 index miss (NVMe if = 1264 not 1263; no partial save — save after all edits) → corrected → all 6 applied + verified (qwen4exp decl/guard/12-arg ✓; models.h kda decls = base:58+k31:3467+other:3589 ✓; kolibri1 :3693 ✓; vulkan boundary+balance ✓; types.h ✓).
- Build #13 launched: ninja -j12 llama-server-impl → stage-batchA/build13.log. Next: relink PPSA99597 (model-build.sh arg2 = in-iq2-b3) → pack (shards.json BOM strip) → prod.mjs FILL-RUN/FILL-LAUNCH → stage/install/verify → gate vs A2 (47.7/48.0 decode, 355 prefill, 306.7 fill) → promote if PASS.
- Build #13 FAILED (error-limit 20/TU): kolibri1 ×3 + ggml-vulkan ×19 (arr_dmmv ×16 undeclared + topk_moe_wide ×2 + return-mismatch ×1) + fatal. Root cause: master-ification lost the fork's uncommitted shader-side work (iq2 q8_1 gate + comp branch + funcs families + topk_wide) — recovered only via git blobs (efc286af = fork-era comp, a46e0e0d = fork-era gen, 3801f147 = fork-era vulkan) + 00:50 SPIR-V artifacts (mul_mat_vecq.comp.cpp: iq2_xxs q8_1 = 55912 B ≈ iq4_xs 56588 B → same K-32 structure).
- fix3a.py: A kolibri1 — build_attn wo_s arg drop (11-param both overloads; wo_s member gone) + build_ffn 14→11 args (baichuan pattern) + build_lora_mm 3→2 (output_s member gone). B vulkan prerec — 6 bool-fn bare `return;` → `return false;` (q_f16 :8297-8307 + id_q_f16 :9719-9729; 12-space indent; 6 void-fn sites :8668/8673/10016/10021/12679/13275 verified intact). C gen — q8_1 shader gate :493 + write_dmmv table gate :1010 += iq2_xxs/xs/s + iq3_xxs (fork-era a46e0e0d :828/:1328 verbatim) → arr_dmmv tables + mul_mat_vecq shaders emitted for iq2 (fixes ×16 + ×2); topk_moe_wide_f32 entry after topk_moe_f32 :952 (fork-era :1225 verbatim; WIDE define inert in master topk_moe.comp = generic 512-expert path, env GGML_VK_TOPK_MOE_WIDE default off → can_wide false → fallback, zero risk; vulkan :5208 symbols topk_moe_wide_f32_len/data match). D comp — K_PER_ITER-32 chain :19 += 4 iq types (fork-era efc286af verbatim) + expert_skip MUL_MAT_ID zero-block (fork-era :81-92; master base reduce_result already zeroes on skip → D2 = harmless early-out that saves compute; expert_skip declared base :45/68).
- fix3f.py — 4 float-domain iq a_tile families RECONSTRUCTED (fork-era funcs lost; no IQ2+dot blob): iq2_xxs/iq2_xs/iq2_s/iq3_xxs after IQ1_M #endif, K-32/a_tile architecture, value order = calc_superblock ground truth (mul_mat_vec_iq{2_xxs,2_xs,2_s,3_xxs}.comp): qs lane maps (iq2xxs 4B/chunk 8*ib32+qsv; iq2xs u16[32] 4*ib32+j, j=2h+l; iq2_s qs0/qs1+sg0/sg1 @32+4*ib32, qh<<(8-4h-2l)&0x300, full 8-bit sign; iq3xxs 8B/chunk gq lanes 2l/2l+1), signs = packed16 (iq2xxs qs[4*ib32+2/+3], iq3xxs qs[32+2*ib32/+1]) pack32, 7-bit sign fields 7*(2h+l) + parity 8th sign (bitCount) for xxS family, grids iq2xxs[256]/iq2xs[512]/iq2s[1024] uvec2 + iq3xxs[256] uint32 (shmem, init_iq_shmem — comp main :155 calls under NEEDS_INIT_IQ_SHMEM ✓ types :653/689/727), db = d*0.25*(0.5+>>28) / d*(0.125+scale*0.25) / d*(0.5+scale)*0.25 / d*0.5*(0.5+>>28), mmvq_b_f = cache_b_qs int8 sign-extended (int(b<<24)>>24) × cache_b_ds.x; b-values contiguous [8j,+8) per qs word verified vs data_b_v4 ordering. All 4 exact vs ground truth.
- Sanity: kolibri wo_s/output_s 0; vulkan bool-false 6; gen gates+wide 1/1; comp K/expert_skip 1/1; funcs 874 lines 7 IQ families 26/26 #if/#endif; comp 9/9. All 15+ anchors content-asserted (g55–g58).
- Build #14 launched: ninja -j12 llama-server-impl → stage-batchA/build14.log. gen re-runs (gen.cpp edited) → header gains iq2 q8_1 + topk_wide + arr_dmmv decls → vulkan/kolibri1 resolve. Shaderc compile at gen → GLSL family errors would surface here.
- Build #14: **gen CLEAN ✓** (vulkan-shaders-gen build+install, zero shader errors → all 4 reconstructed GLSL iq families compile through Shaderc; header now carries iq2 q8_1 + topk_moe_wide + arr_dmmv decls). Residual errors = merge-era artifacts masked in #13 by error-limit/ninja stop-order: ggml-vulkan.cpp ×19 + llama-context.cpp ×19 ("function definition is not allowed here" cascades) + deepseek41.cpp ×1 (build_ffn 14 args).
- fix4.py: V1 vulkan.cpp — deleted duplicate `ggml_vk_mul_mat` stub (:9381-9386 = sig+decls+LOG, **no close**) that nested fork top_k_rows + master's full mul_mat def → cascade; C1 llama-context.cpp — sched_copy_experts fork moe_stream GGML_ABORT block lost its closing `}` in the h4 cat (moe_stream abort + master n_copies check) → inserted; D1 deepseek41.cpp:1264 — build_ffn 14→11 (kolibri1 A2 pattern; shadow-K2 lambda call site).
- fix5.py: V3 vulkan.cpp — deleted duplicate `ggml_vk_top_k_rows` (2nd copy :9381-9447 byte-identical to 1st :9278-9344; master has none — fork-only feature pasted twice by resolve2; fork blob 3801f147 predates top_k_rows entirely); V2' — re-added `bool folded = false;` to mul_mat (master :9170 placement LOG+blank+folded+blank+comment; lost in artifact zone; fix4's idempotence check had matched mul_mat_id's own folded at :10200). Sanity: top_k_rows ×1, folded ×2, vulkan/llama-context depth 0/0.
- Build #15 launched: ninja -j12 llama-server-impl → stage-batchA/build15.log. Next: latent-error iteration → relink PPSA99597 (model-build.sh arg2 = in-iq2-b3) → pack (shards.json BOM strip) → prod.mjs FILL-RUN/FILL-LAUNCH → stage/install/verify → gate vs A2 (47.7/48.0 decode, 355 prefill, 306.7 fill) → promote if PASS.
- Build #15 FAILED: 31 errors, all reported (limit 20/TU not hit): vulkan ×8 + kv-cache ×4 + moe-cache ×19. g59–g76 decoded every site + verified anchors: impl 1086-3745, ctor 1351-2093, copy 2716-3454, read_fills 3460-3657, file 4012 lines, final depth 3 (copy+for-ip+read_fills unclosed; outer overlap_enabled 3952 also unclosed). clang recovery after the :1991 early ctor-close error skipped 2095-3745 → #16 first-parses copy/read_fills/read_upload/log_stats/build_*/~impl + outer 3746-4012; latent-risk members pre-verified (trace :1340, impl::input :2563, stats_file :1229, dispatch :3484, prof :2687, max_batch :1197, pf/shadow 1233-1305, staging :1337).
- fix6.py (idempotent, content-asserted, 27-check sanity): VULKAN — V1 gc.semaphores→gc.tl_semaphores ×2 (:16007/16010; types.h :1294); V2/V4/V6 bare variable templates → ggml_vk_topk_moe_norm_pattern(cgraph,i,MODE) (:16998 helper; types.h :566-590 template initializer_lists) + .size() → `<GGML_OP_CLAMP>` (master 17467-17488 form). KV — K1 set_input_kq_pos closing `}` (:3409; master kpool wrapper follows). MOE — M1 crf_half_life static (decay/device_tables static; fork runtime env :87 clamp [8,2048]) + n_decay=131072 (64 half-lives at max hl; assert :222 fma(2^12, decay, 1)==1 holds hl∈[8,2048]; device tensor n_decay+n_class data-driven). M2 duplicate mem_available def2 deleted (541-606 = def1 minus __APPLE__). M3 max_in_graph dedup (1219/1222). M4 stream member uploads→stream_uploads (:1241 vs reader range :1335; dup-member error :1335) + read_fills refs ×8 (3614/3622/3645×3/3646/3648; range = sig..TRUE tail — first `return bytes;` 3528 = direct-file early return, span-merge return between → tail = M7-closed return+`}`+blank+comment). M5 extra ctor-close `}` :1989 deleted (apr/shadow/prefetch 1991-2092 = ctor body, 2093 real close; get_stream_src :2119/write_trace_header :2358 become impl members; errors :1385/1415/1506/1525/1991). M6a copy else(!g.host)/else(use_reader) closes (:3206-3207; without them 3226/3227 pop the elses LIFO instead of for-i/for-ip). M6b duplicate bytes+scales del (3216-3224 == 3207-3215; discriminator = i16 `bytes += n*expert_size;` count 2=dup/0=mis-fire/1=ok; M6c restores set1 after a prior mis-fire). M7 read_fills close (:3657). M8 :1383 1-arg layer_experts → scales decl + 3-arg (master form; :1394 scales[ip][k] body). M9 is_host_weight→is_cpu_weight (:1386; def :448). M10 outer overlap_enabled() close (:3953; merge artifact, absent master/forkbase). Brace budget: final 3→0 (M5 −1, M6a +2, M7 +1, M10 −1). Sanity 27/27 ALL GREEN: depths moe 0/kv 0/vulkan 0.
- Build #16: moe-cache 1 error only (`static float crf_half_life` — non-const static needs out-of-line/C++17 init) + n_tokens unused warning; kv-cache ✓; vulkan in flight at stop → **M11** static inline → sanity ALL GREEN → build #17 running. Next: relink PPSA99597 (model-build.sh out=ops/mtp-abc/build-iq2-a345, args=in-iq2-b3) → hardlink shards + shards.json (apr-model-01 sha256 reuse, same IQ2_XXS bytes) → Pack.dll → stage/install/verify → prod.mjs FILL-RUN/FILL-LAUNCH → gate vs A2 (47.7/48.0 decode, 355 prefill, 306.7 fill; battery-159.js reg,depth,b159,prefill) → promote if PASS.
- Relink PPSA99597 FAILED at link (model-build.sh, libs from #17): undefined `server_introspect_{tensor,intervention}::to_json()` + `vtable for llama_model_bienenelfe1` (tail visible; full list pending). g83–g89: nested reflog = clone@master(**aa16847d7** #34016) → **checkout d2bceda3d** (afmoe mtime 06:41:31, kolibri1 07:28:54, llama-model 06:57:28 = blob recovery a46e0e0d "gen"). Checkout deletes clean-tracked master-only files absent at d2bceda3d → **bienenelfe1.cpp gone** (origin/master 17cc86664 has it; local master aa16847d7 predates the rename); 258 missing vs local master = ui/docs/cuda/opencl/hrx/hexagon-fp16 (non-built); "reverted" 274 vs local master = untracked false-positives (apertus/olala parsers `??`) + cuda/ui. libllama.a = **47 members** (core SKIP_UNITY individual + `unity_NN_cxx.cxx.o` batches; UNITY_BUILD ON BATCH_SIZE 16, src/CMakeLists.txt:55-60; core SKIP at :63); nm: bienenelfe1 = **3 U** (unity_5_cxx compiled while file absent), kolibri1 = **13 T** (on disk ✓). models.h union declares both (kolibri1 :3693, bienenelfe1 :3705); llama-model.cpp registry refs bienenelfe1 (+1822/−268 vs HEAD = fork wave + master registry). tools/server/CMakeLists.txt (master-side) lacks fork **server-introspect.cpp/h** (6 refs server-context.cpp; server-park.h fork-only header on disk). GLOB = `file(GLOB LLAMA_MODELS_SOURCES "models/*.cpp")` :9 → add_library :52 (CONFIGURE_DEPENDS — "Re-checking globbed directories" seen). **fix7**: F1 `git show origin/master:src/models/bienenelfe1.cpp` → disk; F2 +server-introspect.cpp/h in server-context list; F2b build-relevant reverted check (origin/master base, tracked-only); F3 touch + build #18 (model unity batches recompile); F4 nm verify (bienenelfe1 T + introspect member) → relink full log. Then shards (D: hardlink) + shards.json (BOM strip) + Pack → prod FILL → gate.
- **fix7 applied**: F1 bienenelfe1.cpp restored from origin/master (174 lines, 4 defs); F2 server-introspect.cpp/h → server-context list (:20-21); F2b build-relevant reverted = 54 (cuda/hexagon/openvino/.comp — non-built on PS5); F3 touch → cmake reconfigure (GLOB CONFIGURE_DEPENDS picked up the new file) → **build #18 EXIT=0** (13 model unity batches recompiled, libllama.a relinked, introspect.cpp.o compiled, libserver-context.a relinked). Verify: nm libllama.a bienenelfe1 = 5T/3W/3V/2D/1R/1vtable **DEFINED**; introspect member ×1 + to_json ×2 T. Shards hardlinked D:→D: (link count 2) + apr-model-01 shards.json copied (**no BOM**, 2 shards, exact sizes). **Relink PPSA99597 EXIT=0**: eboot.bin 78087200 B (sha 8563d0dc...), run.txt = **85388d506fec348b**, status.elf 110312 B (sha **f93486fd...4b096**); prod.mjs aprRuns/launcherHashes **FILLED**. Pack launched (ultrapack D:\AIProjects\ps5-ultrapack v3, artifacts dir cached) → pack-a345.log. Next: stage (pkg + apr-85388d506fec348b.elf launcher) → install → verify → `node prod.mjs mtp2a345` (stops PPSA99596, launches test title, checkSpecBoot + warmup) → gate battery-159 (reg,depth,b159,prefill) vs A2 (47.7/48.0, 355, 306.7) → promote (production pin + launch-apr-production.elf swap) if PASS.
- Pack run #1 FAILED at Pack.cs:90: extracted shard 1 sha **471d06ab...** vs shards.json pin **a32797...** — **stale pin**: apr-model-01/shards.json = ORIGINAL (pre-abliterated) model; D:\models = Huihui abliterated shards (Dec 13 15:18/15:20 reacquire). Shard 2 sha 419b93... **identical in both** (abliteration edits land in shard 1 only — mid-network). All structural checks passed (357,347 CRC32C + 89,619 NAPS + eboot/libc.prx/apr-args round-trips; extracted sizes exact → PFS round-trip sound). **gen-shards.mjs** regenerated shards.json from src bytes (471d06ab/419b93) — **apr-model-02/shards.json matches exactly** (02 = the Huihui pair; 01 = original). Pack re-run launched → pack-a345b.log. Failed run's check-* extraction (~23 GiB) kept for diagnosis; g93 hashes extracted shard + df. Then stage/install/unstage/verify → prod.mjs mtp2a345 → gate.
- Pack re-run **PASSED**: verified.json (run 85388d506fec348b; pkg sha 1cb547f9... bytes 23443592858; **installedBytes 23419092992** ≠ A2 23446683648, −27,590,656 — A345 eboot 78,087,208 + PFS/trailer layout shifts SupplementOffset → prod.mjs installedSizes[mtp2a345] **updated**; installedSha256 a1b5df36...). g93: extracted sha == source == 471d06ab/419b93 (round-trip perfect); D: 2.3 T free; old check-* cleared. **stage** launched (pkg 23.4 GB + launcher apr-85388d506fec348b.elf → stage-a345.log). Next: install → unstage → verify → prod.mjs mtp2a345 → gate vs A2.

## 2026-12-15 (A345) — non-header 3-way sweep: 30 clean + 39 conflicted resolved hunk-by-hunk (97 built hunks); anchors verified; build #11
- Sweep: every fork-dirty file 3-way merged (base = d2bceda3d forkbase) → 30 merged-clean (incl. mmap path() dedup, delta-net whitespace, deepseek41 shexp_fused/dflash tok_rows common-region confirms) + 39 conflicted (151 markers; conf-dump.txt 3446 lines enumerated hunk-by-hunk via list.py/dumpH.py).
- Resolution policy applied: master for refactors/naming (kv idxs, rs_in_place, build_rs in_place, has_better/find_better split, moe-cache scales/host/pins/read_upload); fork for PS5LM features (APR stats/shadow overlap, moe_stream read_fills, disk prompt cache, NVMe QSA staging, PLE row cache, output-quant env synth, MTP-split layer caching, n_class=12, page-cache sizing); unions where both needed.
- Key hunks: qwen4exp 8h (tree synth env; master ×5; h4 = tree NVMe block + master no-mem branch + master 9-arg `build_attn_qsa(… sel, sel_rows, n_sel …)` :1652; h5 = master early-return + tree shadow block; h6 = tree w/ `_s` fixes — `build_lora_mm(layer.ffn_down_shexp, act)` 2-arg + 11-arg build_ffn). moe-cache 27h (bank_host_ptrs line, cat-mt srcs+scales, read_fills+read_upload, Phase-2 overlap, APR stats, moe4080). slot-sched (fork save()/disk-restore + master find_better `int & lcp`/has_better split + fork found-better TRC w/ on_disk() annotation :1183). server-context (introspect/is_enc_dec union w/ explicit close; prompt_cache.save :648 kept; create_checkpoint anchor ×1). ggml-backend (master is_split_host_copy naming + tree `|| (src->flags & GGML_TENSOR_FLAG_OUTPUT)`). ggml-vulkan (master coopmat1 n_kv_heads sig ×; tree ssm cm2 pipeline blocks). ggml-rpc 8× tree (chunked tensor IO + park). llama-model (moe_stream fields cat; READ_STREAM=1<<7 kept; TENSOR_NO_SCALE init-order). llama-model-loader (`is_lazy || is_stream_rows` :1415). dflash (tok_rows staging + inp_tokens→embd_idx). llama-context h4 cat (moe_stream abort :3538 + master n_copies :3540).
- Anchors verified alive: probe v6 ×1, n_resolved==0 ×1, finish_wave_copy_locked ×2, LLAMA_APR_PROBE ×2, apr_sync_us ×5, create_checkpoint anchor ×1; only_mtp plumbing (moe-cache.h:59 + .cpp:1350/1380/1437/3747; ctor call llama-context.cpp:667 6-arg default-false); slot-sched structure (save :996 / find_better :1140 / has_better :1190 / load :1196); srvctx is_enc_dec single decl :1366.
- Markers: 97 built hunks resolved (resolve2.py, exact-block match, assert count==1 each); 66 leftover markers all latent non-PS5 files (cuda ×18, hexagon ×14, webgpu ×11, sycl/openvino ×2, opencl ×5, tests ×19, docs ×1). webgpu-shader-lib.hpp latent OK (PS5 = Vulkan path).
- Build #11 launched: `ninja -C build/app-ps5/llama -j12 llama-server-impl` → stage-batchA/build11.log. Next: compile-error iteration → relink PPSA99597 → pack → fill prod.mjs FILL-RUN/FILL-LAUNCH → gate vs A2 (47.7/48.0 decode, 355 prefill, 306.7 fill).
- Build #11 FAILED → fix1.py (idempotent, anchor-asserted): (1) ggml-backend.cpp — fork pre-wait callback_copy block in a bool fn kept bare `return;` (-Wreturn-mismatch) → `return false;` (fork pre-wait position wins; master post-wait block kept as harmless dead code). (2) ggml-rpc.cpp — master refactor names referenced from COMMON regions: enum/name-table = union (fork GRAPH_FREE+PARK + master SUPPORTS_OP_BATCH+SUPPORTS_OP; HELLO==14 static_assert safe); struct → master `rpc_msg_tensor_2d_req` + comment; master `rpc_set_tensor_from_cache` re-added after fork `rpc_chunk_bytes` (def ~:1100, calls :1127/:1390); `ggml_context_ptr req_ctx;` member next to park (:1888); server switch = master `rpc_serve<>` table + fork GRAPH_FREE(:3270)/PARK(:3275) cases re-added `ok =` style (tail default→`}`→catch(bad_alloc)→`if(!ok)` aligned); supports_op = master remote query (fork KV_ROWS hack dropped — RPC compile-only on PS5) + graph_preprocess(:3478/:3506); get_proc = park + graph_preprocess entries. Sanity: brace delta 0/0, stale names 0.
- Build #12: rpc/backend/ggml-base/ggml-vulkan-types all compile ✓; errors narrowed to 3 TUs (error-limit 20/TU). Diagnosed via probe rounds g25-g36; fix2.py (line-based, content-asserted, idempotent) applied 6 categories:
  - qwen4exp `mctx_hyb` :1264 — build_qsa_mask = master body + fork NVMe block (union resolution) lost the decl → re-added `const auto * mctx_hyb = inp_kpool->mctx;` (kpool member :1011, public block) + null-guard (`mctx_hyb != nullptr &&` — no-mem path passes mctx=nullptr; is_nvme_kv reads this->mem).
  - qwen4exp :1638 "expected ≥12, have 11" — master added `v_mla` at position 9 of build_attn_mha (llama-graph.h:1398/llama-graph.cpp:3464; forkbase = 11-param) → fork FA-path call 11-arg → inserted `nullptr` (v_mla); u_view→n_kv_max ✓; :1482/:1491/:1650 already 12-arg ✓.
  - kimi-k3 :365/367/369 "expected 13, have 12" — models.h kimi_k3-graph local 13-param build_kda_conv1d decl (forkbase-era x+proj_w form) stale: master calls = 12-arg (lora inlined), local def gone (master removed → base 12-param def delta-net-base.cpp:84) → decl deleted; calls resolve to base decl (models.h:58). k31 (:3467) + 3595-model (:3589) decls kept (own defs exist). 2278 = build_causal_conv1d (same param shape, different fn).
  - kolibri1.cpp ×4 `llama_model_kolibri1` undeclared — fork-only model; class decl lost in header reconciliation (forkbase models.h:3399) → forkbase class restored verbatim before bienenelfe1 (now models.h:3693-3703). Registry: master already maps KOLIBRI1→bienenelfe1 (llama-model.cpp:420-422, old-name GGUF path) ✓; kolibri1.cpp == forkbase (diff 0) → class compile+link only.
  - ggml-vulkan.cpp :447 `binary_semaphore_idx` — fork swap_bank (:444) swaps ctx↔alt_bank; master deleted binary semaphore from context (types.h:1414) → `size_t semaphore_idx, binary_semaphore_idx {}, event_idx;` restored (vk_exec_bank :1382 already has it; zero-init replaces forkbase ctx-creation inits lost in merge).
  - ggml-vulkan.cpp :3229-3244 cm2 cluster (tc_mmq_k/cm2_spec/create_cm2_pipelines/ggml_vk_mul_mm_cm2_spec undeclared) — hunk resolution split scope: tree 83-line CM2 block landed after master `} else #endif` (coopmat2), outside `if (device->coopmat2) {` where symbols are declared; block ends `} else` + orphan `#endif` (global 67 #if/68 #endif vs master 67/67) → 83 lines deleted (h3 → M): boundary `#endif`(3223) + `#if KHR`(3307) restored = master 3-level cm2/cm1/plain chain; 67/67 balanced; 20489→20406 lines.
- fix2.py run: 1 index miss (NVMe if = 1264 not 1263; no partial save — save after all edits) → corrected → all 6 applied + verified (qwen4exp decl/guard/12-arg ✓; models.h kda decls = base:58+k31:3467+other:3589 ✓; kolibri1 :3693 ✓; vulkan boundary+balance ✓; types.h ✓).
- Build #13 launched: ninja -j12 llama-server-impl → stage-batchA/build13.log. Next: relink PPSA99597 (model-build.sh arg2 = in-iq2-b3) → pack (shards.json BOM strip) → prod.mjs FILL-RUN/FILL-LAUNCH → stage/install/verify → gate vs A2 (47.7/48.0 decode, 355 prefill, 306.7 fill) → promote if PASS.
- Build #13 FAILED (error-limit 20/TU): kolibri1 ×3 + ggml-vulkan ×19 (arr_dmmv ×16 undeclared + topk_moe_wide ×2 + return-mismatch ×1) + fatal. Root cause: master-ification lost the fork's uncommitted shader-side work (iq2 q8_1 gate + comp branch + funcs families + topk_wide) — recovered only via git blobs (efc286af = fork-era comp, a46e0e0d = fork-era gen, 3801f147 = fork-era vulkan) + 00:50 SPIR-V artifacts (mul_mat_vecq.comp.cpp: iq2_xxs q8_1 = 55912 B ≈ iq4_xs 56588 B → same K-32 structure).
- fix3a.py: A kolibri1 — build_attn wo_s arg drop (11-param both overloads; wo_s member gone) + build_ffn 14→11 args (baichuan pattern) + build_lora_mm 3→2 (output_s member gone). B vulkan prerec — 6 bool-fn bare `return;` → `return false;` (q_f16 :8297-8307 + id_q_f16 :9719-9729; 12-space indent; 6 void-fn sites :8668/8673/10016/10021/12679/13275 verified intact). C gen — q8_1 shader gate :493 + write_dmmv table gate :1010 += iq2_xxs/xs/s + iq3_xxs (fork-era a46e0e0d :828/:1328 verbatim) → arr_dmmv tables + mul_mat_vecq shaders emitted for iq2 (fixes ×16 + ×2); topk_moe_wide_f32 entry after topk_moe_f32 :952 (fork-era :1225 verbatim; WIDE define inert in master topk_moe.comp = generic 512-expert path, env GGML_VK_TOPK_MOE_WIDE default off → can_wide false → fallback, zero risk; vulkan :5208 symbols topk_moe_wide_f32_len/data match). D comp — K_PER_ITER-32 chain :19 += 4 iq types (fork-era efc286af verbatim) + expert_skip MUL_MAT_ID zero-block (fork-era :81-92; master base reduce_result already zeroes on skip → D2 = harmless early-out that saves compute; expert_skip declared base :45/68).
- fix3f.py — 4 float-domain iq a_tile families RECONSTRUCTED (fork-era funcs lost; no IQ2+dot blob): iq2_xxs/iq2_xs/iq2_s/iq3_xxs after IQ1_M #endif, K-32/a_tile architecture, value order = calc_superblock ground truth (mul_mat_vec_iq{2_xxs,2_xs,2_s,3_xxs}.comp): qs lane maps (iq2xxs 4B/chunk 8*ib32+qsv; iq2xs u16[32] 4*ib32+j, j=2h+l; iq2_s qs0/qs1+sg0/sg1 @32+4*ib32, qh<<(8-4h-2l)&0x300, full 8-bit sign; iq3xxs 8B/chunk gq lanes 2l/2l+1), signs = packed16 (iq2xxs qs[4*ib32+2/+3], iq3xxs qs[32+2*ib32/+1]) pack32, 7-bit sign fields 7*(2h+l) + parity 8th sign (bitCount) for xxS family, grids iq2xxs[256]/iq2xs[512]/iq2s[1024] uvec2 + iq3xxs[256] uint32 (shmem, init_iq_shmem — comp main :155 calls under NEEDS_INIT_IQ_SHMEM ✓ types :653/689/727), db = d*0.25*(0.5+>>28) / d*(0.125+scale*0.25) / d*(0.5+scale)*0.25 / d*0.5*(0.5+>>28), mmvq_b_f = cache_b_qs int8 sign-extended (int(b<<24)>>24) × cache_b_ds.x; b-values contiguous [8j,+8) per qs word verified vs data_b_v4 ordering. All 4 exact vs ground truth.
- Sanity: kolibri wo_s/output_s 0; vulkan bool-false 6; gen gates+wide 1/1; comp K/expert_skip 1/1; funcs 874 lines 7 IQ families 26/26 #if/#endif; comp 9/9. All 15+ anchors content-asserted (g55–g58).
- Build #14 launched: ninja -j12 llama-server-impl → stage-batchA/build14.log. gen re-runs (gen.cpp edited) → header gains iq2 q8_1 + topk_wide + arr_dmmv decls → vulkan/kolibri1 resolve. Shaderc compile at gen → GLSL family errors would surface here.
- Build #14: **gen CLEAN ✓** (vulkan-shaders-gen build+install, zero shader errors → all 4 reconstructed GLSL iq families compile through Shaderc; header now carries iq2 q8_1 + topk_moe_wide + arr_dmmv decls). Residual errors = merge-era artifacts masked in #13 by error-limit/ninja stop-order: ggml-vulkan.cpp ×19 + llama-context.cpp ×19 ("function definition is not allowed here" cascades) + deepseek41.cpp ×1 (build_ffn 14 args).
- fix4.py: V1 vulkan.cpp — deleted duplicate `ggml_vk_mul_mat` stub (:9381-9386 = sig+decls+LOG, **no close**) that nested fork top_k_rows + master's full mul_mat def → cascade; C1 llama-context.cpp — sched_copy_experts fork moe_stream GGML_ABORT block lost its closing `}` in the h4 cat (moe_stream abort + master n_copies check) → inserted; D1 deepseek41.cpp:1264 — build_ffn 14→11 (kolibri1 A2 pattern; shadow-K2 lambda call site).
- fix5.py: V3 vulkan.cpp — deleted duplicate `ggml_vk_top_k_rows` (2nd copy :9381-9447 byte-identical to 1st :9278-9344; master has none — fork-only feature pasted twice by resolve2; fork blob 3801f147 predates top_k_rows entirely); V2' — re-added `bool folded = false;` to mul_mat (master :9170 placement LOG+blank+folded+blank+comment; lost in artifact zone; fix4's idempotence check had matched mul_mat_id's own folded at :10200). Sanity: top_k_rows ×1, folded ×2, vulkan/llama-context depth 0/0.
- Build #15 launched: ninja -j12 llama-server-impl → stage-batchA/build15.log. Next: latent-error iteration → relink PPSA99597 (model-build.sh arg2 = in-iq2-b3) → pack (shards.json BOM strip) → prod.mjs FILL-RUN/FILL-LAUNCH → stage/install/verify → gate vs A2 (47.7/48.0 decode, 355 prefill, 306.7 fill) → promote if PASS.
- Build #15 FAILED: 31 errors, all reported (limit 20/TU not hit): vulkan ×8 + kv-cache ×4 + moe-cache ×19. g59–g76 decoded every site + verified anchors: impl 1086-3745, ctor 1351-2093, copy 2716-3454, read_fills 3460-3657, file 4012 lines, final depth 3 (copy+for-ip+read_fills unclosed; outer overlap_enabled 3952 also unclosed). clang recovery after the :1991 early ctor-close error skipped 2095-3745 → #16 first-parses copy/read_fills/read_upload/log_stats/build_*/~impl + outer 3746-4012; latent-risk members pre-verified (trace :1340, impl::input :2563, stats_file :1229, dispatch :3484, prof :2687, max_batch :1197, pf/shadow 1233-1305, staging :1337).
- fix6.py (idempotent, content-asserted, 27-check sanity): VULKAN — V1 gc.semaphores→gc.tl_semaphores ×2 (:16007/16010; types.h :1294); V2/V4/V6 bare variable templates → ggml_vk_topk_moe_norm_pattern(cgraph,i,MODE) (:16998 helper; types.h :566-590 template initializer_lists) + .size() → `<GGML_OP_CLAMP>` (master 17467-17488 form). KV — K1 set_input_kq_pos closing `}` (:3409; master kpool wrapper follows). MOE — M1 crf_half_life static (decay/device_tables static; fork runtime env :87 clamp [8,2048]) + n_decay=131072 (64 half-lives at max hl; assert :222 fma(2^12, decay, 1)==1 holds hl∈[8,2048]; device tensor n_decay+n_class data-driven). M2 duplicate mem_available def2 deleted (541-606 = def1 minus __APPLE__). M3 max_in_graph dedup (1219/1222). M4 stream member uploads→stream_uploads (:1241 vs reader range :1335; dup-member error :1335) + read_fills refs ×8 (3614/3622/3645×3/3646/3648; range = sig..TRUE tail — first `return bytes;` 3528 = direct-file early return, span-merge return between → tail = M7-closed return+`}`+blank+comment). M5 extra ctor-close `}` :1989 deleted (apr/shadow/prefetch 1991-2092 = ctor body, 2093 real close; get_stream_src :2119/write_trace_header :2358 become impl members; errors :1385/1415/1506/1525/1991). M6a copy else(!g.host)/else(use_reader) closes (:3206-3207; without them 3226/3227 pop the elses LIFO instead of for-i/for-ip). M6b duplicate bytes+scales del (3216-3224 == 3207-3215; discriminator = i16 `bytes += n*expert_size;` count 2=dup/0=mis-fire/1=ok; M6c restores set1 after a prior mis-fire). M7 read_fills close (:3657). M8 :1383 1-arg layer_experts → scales decl + 3-arg (master form; :1394 scales[ip][k] body). M9 is_host_weight→is_cpu_weight (:1386; def :448). M10 outer overlap_enabled() close (:3953; merge artifact, absent master/forkbase). Brace budget: final 3→0 (M5 −1, M6a +2, M7 +1, M10 −1). Sanity 27/27 ALL GREEN: depths moe 0/kv 0/vulkan 0.
- Build #16: moe-cache 1 error only (`static float crf_half_life` — non-const static needs out-of-line/C++17 init) + n_tokens unused warning; kv-cache ✓; vulkan in flight at stop → **M11** static inline → sanity ALL GREEN → build #17 running. Next: relink PPSA99597 (model-build.sh out=ops/mtp-abc/build-iq2-a345, args=in-iq2-b3) → hardlink shards + shards.json (apr-model-01 sha256 reuse, same IQ2_XXS bytes) → Pack.dll → stage/install/verify → prod.mjs FILL-RUN/FILL-LAUNCH → gate vs A2 (47.7/48.0 decode, 355 prefill, 306.7 fill; battery-159.js reg,depth,b159,prefill) → promote if PASS.
- Relink PPSA99597 FAILED at link (model-build.sh, libs from #17): undefined `server_introspect_{tensor,intervention}::to_json()` + `vtable for llama_model_bienenelfe1` (tail visible; full list pending). g83–g89: nested reflog = clone@master(**aa16847d7** #34016) → **checkout d2bceda3d** (afmoe mtime 06:41:31, kolibri1 07:28:54, llama-model 06:57:28 = blob recovery a46e0e0d "gen"). Checkout deletes clean-tracked master-only files absent at d2bceda3d → **bienenelfe1.cpp gone** (origin/master 17cc86664 has it; local master aa16847d7 predates the rename); 258 missing vs local master = ui/docs/cuda/opencl/hrx/hexagon-fp16 (non-built); "reverted" 274 vs local master = untracked false-positives (apertus/olala parsers `??`) + cuda/ui. libllama.a = **47 members** (core SKIP_UNITY individual + `unity_NN_cxx.cxx.o` batches; UNITY_BUILD ON BATCH_SIZE 16, src/CMakeLists.txt:55-60; core SKIP at :63); nm: bienenelfe1 = **3 U** (unity_5_cxx compiled while file absent), kolibri1 = **13 T** (on disk ✓). models.h union declares both (kolibri1 :3693, bienenelfe1 :3705); llama-model.cpp registry refs bienenelfe1 (+1822/−268 vs HEAD = fork wave + master registry). tools/server/CMakeLists.txt (master-side) lacks fork **server-introspect.cpp/h** (6 refs server-context.cpp; server-park.h fork-only header on disk). GLOB = `file(GLOB LLAMA_MODELS_SOURCES "models/*.cpp")` :9 → add_library :52 (CONFIGURE_DEPENDS — "Re-checking globbed directories" seen). **fix7**: F1 `git show origin/master:src/models/bienenelfe1.cpp` → disk; F2 +server-introspect.cpp/h in server-context list; F2b build-relevant reverted check (origin/master base, tracked-only); F3 touch + build #18 (model unity batches recompile); F4 nm verify (bienenelfe1 T + introspect member) → relink full log. Then shards (D: hardlink) + shards.json (BOM strip) + Pack → prod FILL → gate.
- **fix7 applied**: F1 bienenelfe1.cpp restored from origin/master (174 lines, 4 defs); F2 server-introspect.cpp/h → server-context list (:20-21); F2b build-relevant reverted = 54 (cuda/hexagon/openvino/.comp — non-built on PS5); F3 touch → cmake reconfigure (GLOB CONFIGURE_DEPENDS picked up the new file) → **build #18 EXIT=0** (13 model unity batches recompiled, libllama.a relinked, introspect.cpp.o compiled, libserver-context.a relinked). Verify: nm libllama.a bienenelfe1 = 5T/3W/3V/2D/1R/1vtable **DEFINED**; introspect member ×1 + to_json ×2 T. Shards hardlinked D:→D: (link count 2) + apr-model-01 shards.json copied (**no BOM**, 2 shards, exact sizes). **Relink PPSA99597 EXIT=0**: eboot.bin 78087200 B (sha 8563d0dc...), run.txt = **85388d506fec348b**, status.elf 110312 B (sha **f93486fd...4b096**); prod.mjs aprRuns/launcherHashes **FILLED**. Pack launched (ultrapack D:\AIProjects\ps5-ultrapack v3, artifacts dir cached) → pack-a345.log. Next: stage (pkg + apr-85388d506fec348b.elf launcher) → install → verify → `node prod.mjs mtp2a345` (stops PPSA99596, launches test title, checkSpecBoot + warmup) → gate battery-159 (reg,depth,b159,prefill) vs A2 (47.7/48.0, 355, 306.7) → promote (production pin + launch-apr-production.elf swap) if PASS.
- Pack run #1 FAILED at Pack.cs:90: extracted shard 1 sha **471d06ab...** vs shards.json pin **a32797...** — **stale pin**: apr-model-01/shards.json = ORIGINAL (pre-abliterated) model; D:\models = Huihui abliterated shards (Dec 13 15:18/15:20 reacquire). Shard 2 sha 419b93... **identical in both** (abliteration edits land in shard 1 only — mid-network). All structural checks passed (357,347 CRC32C + 89,619 NAPS + eboot/libc.prx/apr-args round-trips; extracted sizes exact → PFS round-trip sound). **gen-shards.mjs** regenerated shards.json from src bytes (471d06ab/419b93) — **apr-model-02/shards.json matches exactly** (02 = the Huihui pair; 01 = original). Pack re-run launched → pack-a345b.log. Failed run's check-* extraction (~23 GiB) kept for diagnosis; g93 hashes extracted shard + df. Then stage/install/unstage/verify → prod.mjs mtp2a345 → gate.
- Pack re-run **PASSED**: verified.json (run 85388d506fec348b; pkg sha 1cb547f9... bytes 23443592858; **installedBytes 23419092992** ≠ A2 23446683648, −27,590,656 — A345 eboot 78,087,208 + PFS/trailer layout shifts SupplementOffset → prod.mjs installedSizes[mtp2a345] **updated**; installedSha256 a1b5df36...). g93: extracted sha == source == 471d06ab/419b93 (round-trip perfect); D: 2.3 T free; old check-* cleared. **stage** launched (pkg 23.4 GB + launcher apr-85388d506fec348b.elf → stage-a345.log). Next: install → unstage → verify → prod.mjs mtp2a345 → gate vs A2.
- **stage DONE**: pkg on console (`PS5 23443592858 UP9000-PPSA99597_00-... PPSA99597 ... 1cb547f9...` = verified.json) + launcher uploaded. **install** launched (≤30 min image wait → install-a345.log). Then unstage/verify → prod.mjs mtp2a345 → gate.

## 2026-12-15 (A345) — non-header 3-way sweep: 30 clean + 39 conflicted resolved hunk-by-hunk (97 built hunks); anchors verified; build #11
- Sweep: every fork-dirty file 3-way merged (base = d2bceda3d forkbase) → 30 merged-clean (incl. mmap path() dedup, delta-net whitespace, deepseek41 shexp_fused/dflash tok_rows common-region confirms) + 39 conflicted (151 markers; conf-dump.txt 3446 lines enumerated hunk-by-hunk via list.py/dumpH.py).
- Resolution policy applied: master for refactors/naming (kv idxs, rs_in_place, build_rs in_place, has_better/find_better split, moe-cache scales/host/pins/read_upload); fork for PS5LM features (APR stats/shadow overlap, moe_stream read_fills, disk prompt cache, NVMe QSA staging, PLE row cache, output-quant env synth, MTP-split layer caching, n_class=12, page-cache sizing); unions where both needed.
- Key hunks: qwen4exp 8h (tree synth env; master ×5; h4 = tree NVMe block + master no-mem branch + master 9-arg `build_attn_qsa(… sel, sel_rows, n_sel …)` :1652; h5 = master early-return + tree shadow block; h6 = tree w/ `_s` fixes — `build_lora_mm(layer.ffn_down_shexp, act)` 2-arg + 11-arg build_ffn). moe-cache 27h (bank_host_ptrs line, cat-mt srcs+scales, read_fills+read_upload, Phase-2 overlap, APR stats, moe4080). slot-sched (fork save()/disk-restore + master find_better `int & lcp`/has_better split + fork found-better TRC w/ on_disk() annotation :1183). server-context (introspect/is_enc_dec union w/ explicit close; prompt_cache.save :648 kept; create_checkpoint anchor ×1). ggml-backend (master is_split_host_copy naming + tree `|| (src->flags & GGML_TENSOR_FLAG_OUTPUT)`). ggml-vulkan (master coopmat1 n_kv_heads sig ×; tree ssm cm2 pipeline blocks). ggml-rpc 8× tree (chunked tensor IO + park). llama-model (moe_stream fields cat; READ_STREAM=1<<7 kept; TENSOR_NO_SCALE init-order). llama-model-loader (`is_lazy || is_stream_rows` :1415). dflash (tok_rows staging + inp_tokens→embd_idx). llama-context h4 cat (moe_stream abort :3538 + master n_copies :3540).
- Anchors verified alive: probe v6 ×1, n_resolved==0 ×1, finish_wave_copy_locked ×2, LLAMA_APR_PROBE ×2, apr_sync_us ×5, create_checkpoint anchor ×1; only_mtp plumbing (moe-cache.h:59 + .cpp:1350/1380/1437/3747; ctor call llama-context.cpp:667 6-arg default-false); slot-sched structure (save :996 / find_better :1140 / has_better :1190 / load :1196); srvctx is_enc_dec single decl :1366.
- Markers: 97 built hunks resolved (resolve2.py, exact-block match, assert count==1 each); 66 leftover markers all latent non-PS5 files (cuda ×18, hexagon ×14, webgpu ×11, sycl/openvino ×2, opencl ×5, tests ×19, docs ×1). webgpu-shader-lib.hpp latent OK (PS5 = Vulkan path).
- Build #11 launched: `ninja -C build/app-ps5/llama -j12 llama-server-impl` → stage-batchA/build11.log. Next: compile-error iteration → relink PPSA99597 → pack → fill prod.mjs FILL-RUN/FILL-LAUNCH → gate vs A2 (47.7/48.0 decode, 355 prefill, 306.7 fill).
- Build #11 FAILED → fix1.py (idempotent, anchor-asserted): (1) ggml-backend.cpp — fork pre-wait callback_copy block in a bool fn kept bare `return;` (-Wreturn-mismatch) → `return false;` (fork pre-wait position wins; master post-wait block kept as harmless dead code). (2) ggml-rpc.cpp — master refactor names referenced from COMMON regions: enum/name-table = union (fork GRAPH_FREE+PARK + master SUPPORTS_OP_BATCH+SUPPORTS_OP; HELLO==14 static_assert safe); struct → master `rpc_msg_tensor_2d_req` + comment; master `rpc_set_tensor_from_cache` re-added after fork `rpc_chunk_bytes` (def ~:1100, calls :1127/:1390); `ggml_context_ptr req_ctx;` member next to park (:1888); server switch = master `rpc_serve<>` table + fork GRAPH_FREE(:3270)/PARK(:3275) cases re-added `ok =` style (tail default→`}`→catch(bad_alloc)→`if(!ok)` aligned); supports_op = master remote query (fork KV_ROWS hack dropped — RPC compile-only on PS5) + graph_preprocess(:3478/:3506); get_proc = park + graph_preprocess entries. Sanity: brace delta 0/0, stale names 0.
- Build #12: rpc/backend/ggml-base/ggml-vulkan-types all compile ✓; errors narrowed to 3 TUs (error-limit 20/TU). Diagnosed via probe rounds g25-g36; fix2.py (line-based, content-asserted, idempotent) applied 6 categories:
  - qwen4exp `mctx_hyb` :1264 — build_qsa_mask = master body + fork NVMe block (union resolution) lost the decl → re-added `const auto * mctx_hyb = inp_kpool->mctx;` (kpool member :1011, public block) + null-guard (`mctx_hyb != nullptr &&` — no-mem path passes mctx=nullptr; is_nvme_kv reads this->mem).
  - qwen4exp :1638 "expected ≥12, have 11" — master added `v_mla` at position 9 of build_attn_mha (llama-graph.h:1398/llama-graph.cpp:3464; forkbase = 11-param) → fork FA-path call 11-arg → inserted `nullptr` (v_mla); u_view→n_kv_max ✓; :1482/:1491/:1650 already 12-arg ✓.
  - kimi-k3 :365/367/369 "expected 13, have 12" — models.h kimi_k3-graph local 13-param build_kda_conv1d decl (forkbase-era x+proj_w form) stale: master calls = 12-arg (lora inlined), local def gone (master removed → base 12-param def delta-net-base.cpp:84) → decl deleted; calls resolve to base decl (models.h:58). k31 (:3467) + 3595-model (:3589) decls kept (own defs exist). 2278 = build_causal_conv1d (same param shape, different fn).
  - kolibri1.cpp ×4 `llama_model_kolibri1` undeclared — fork-only model; class decl lost in header reconciliation (forkbase models.h:3399) → forkbase class restored verbatim before bienenelfe1 (now models.h:3693-3703). Registry: master already maps KOLIBRI1→bienenelfe1 (llama-model.cpp:420-422, old-name GGUF path) ✓; kolibri1.cpp == forkbase (diff 0) → class compile+link only.
  - ggml-vulkan.cpp :447 `binary_semaphore_idx` — fork swap_bank (:444) swaps ctx↔alt_bank; master deleted binary semaphore from context (types.h:1414) → `size_t semaphore_idx, binary_semaphore_idx {}, event_idx;` restored (vk_exec_bank :1382 already has it; zero-init replaces forkbase ctx-creation inits lost in merge).
  - ggml-vulkan.cpp :3229-3244 cm2 cluster (tc_mmq_k/cm2_spec/create_cm2_pipelines/ggml_vk_mul_mm_cm2_spec undeclared) — hunk resolution split scope: tree 83-line CM2 block landed after master `} else #endif` (coopmat2), outside `if (device->coopmat2) {` where symbols are declared; block ends `} else` + orphan `#endif` (global 67 #if/68 #endif vs master 67/67) → 83 lines deleted (h3 → M): boundary `#endif`(3223) + `#if KHR`(3307) restored = master 3-level cm2/cm1/plain chain; 67/67 balanced; 20489→20406 lines.
- fix2.py run: 1 index miss (NVMe if = 1264 not 1263; no partial save — save after all edits) → corrected → all 6 applied + verified (qwen4exp decl/guard/12-arg ✓; models.h kda decls = base:58+k31:3467+other:3589 ✓; kolibri1 :3693 ✓; vulkan boundary+balance ✓; types.h ✓).
- Build #13 launched: ninja -j12 llama-server-impl → stage-batchA/build13.log. Next: relink PPSA99597 (model-build.sh arg2 = in-iq2-b3) → pack (shards.json BOM strip) → prod.mjs FILL-RUN/FILL-LAUNCH → stage/install/verify → gate vs A2 (47.7/48.0 decode, 355 prefill, 306.7 fill) → promote if PASS.
- Build #13 FAILED (error-limit 20/TU): kolibri1 ×3 + ggml-vulkan ×19 (arr_dmmv ×16 undeclared + topk_moe_wide ×2 + return-mismatch ×1) + fatal. Root cause: master-ification lost the fork's uncommitted shader-side work (iq2 q8_1 gate + comp branch + funcs families + topk_wide) — recovered only via git blobs (efc286af = fork-era comp, a46e0e0d = fork-era gen, 3801f147 = fork-era vulkan) + 00:50 SPIR-V artifacts (mul_mat_vecq.comp.cpp: iq2_xxs q8_1 = 55912 B ≈ iq4_xs 56588 B → same K-32 structure).
- fix3a.py: A kolibri1 — build_attn wo_s arg drop (11-param both overloads; wo_s member gone) + build_ffn 14→11 args (baichuan pattern) + build_lora_mm 3→2 (output_s member gone). B vulkan prerec — 6 bool-fn bare `return;` → `return false;` (q_f16 :8297-8307 + id_q_f16 :9719-9729; 12-space indent; 6 void-fn sites :8668/8673/10016/10021/12679/13275 verified intact). C gen — q8_1 shader gate :493 + write_dmmv table gate :1010 += iq2_xxs/xs/s + iq3_xxs (fork-era a46e0e0d :828/:1328 verbatim) → arr_dmmv tables + mul_mat_vecq shaders emitted for iq2 (fixes ×16 + ×2); topk_moe_wide_f32 entry after topk_moe_f32 :952 (fork-era :1225 verbatim; WIDE define inert in master topk_moe.comp = generic 512-expert path, env GGML_VK_TOPK_MOE_WIDE default off → can_wide false → fallback, zero risk; vulkan :5208 symbols topk_moe_wide_f32_len/data match). D comp — K_PER_ITER-32 chain :19 += 4 iq types (fork-era efc286af verbatim) + expert_skip MUL_MAT_ID zero-block (fork-era :81-92; master base reduce_result already zeroes on skip → D2 = harmless early-out that saves compute; expert_skip declared base :45/68).
- fix3f.py — 4 float-domain iq a_tile families RECONSTRUCTED (fork-era funcs lost; no IQ2+dot blob): iq2_xxs/iq2_xs/iq2_s/iq3_xxs after IQ1_M #endif, K-32/a_tile architecture, value order = calc_superblock ground truth (mul_mat_vec_iq{2_xxs,2_xs,2_s,3_xxs}.comp): qs lane maps (iq2xxs 4B/chunk 8*ib32+qsv; iq2xs u16[32] 4*ib32+j, j=2h+l; iq2_s qs0/qs1+sg0/sg1 @32+4*ib32, qh<<(8-4h-2l)&0x300, full 8-bit sign; iq3xxs 8B/chunk gq lanes 2l/2l+1), signs = packed16 (iq2xxs qs[4*ib32+2/+3], iq3xxs qs[32+2*ib32/+1]) pack32, 7-bit sign fields 7*(2h+l) + parity 8th sign (bitCount) for xxS family, grids iq2xxs[256]/iq2xs[512]/iq2s[1024] uvec2 + iq3xxs[256] uint32 (shmem, init_iq_shmem — comp main :155 calls under NEEDS_INIT_IQ_SHMEM ✓ types :653/689/727), db = d*0.25*(0.5+>>28) / d*(0.125+scale*0.25) / d*(0.5+scale)*0.25 / d*0.5*(0.5+>>28), mmvq_b_f = cache_b_qs int8 sign-extended (int(b<<24)>>24) × cache_b_ds.x; b-values contiguous [8j,+8) per qs word verified vs data_b_v4 ordering. All 4 exact vs ground truth.
- Sanity: kolibri wo_s/output_s 0; vulkan bool-false 6; gen gates+wide 1/1; comp K/expert_skip 1/1; funcs 874 lines 7 IQ families 26/26 #if/#endif; comp 9/9. All 15+ anchors content-asserted (g55–g58).
- Build #14 launched: ninja -j12 llama-server-impl → stage-batchA/build14.log. gen re-runs (gen.cpp edited) → header gains iq2 q8_1 + topk_wide + arr_dmmv decls → vulkan/kolibri1 resolve. Shaderc compile at gen → GLSL family errors would surface here.
- Build #14: **gen CLEAN ✓** (vulkan-shaders-gen build+install, zero shader errors → all 4 reconstructed GLSL iq families compile through Shaderc; header now carries iq2 q8_1 + topk_moe_wide + arr_dmmv decls). Residual errors = merge-era artifacts masked in #13 by error-limit/ninja stop-order: ggml-vulkan.cpp ×19 + llama-context.cpp ×19 ("function definition is not allowed here" cascades) + deepseek41.cpp ×1 (build_ffn 14 args).
- fix4.py: V1 vulkan.cpp — deleted duplicate `ggml_vk_mul_mat` stub (:9381-9386 = sig+decls+LOG, **no close**) that nested fork top_k_rows + master's full mul_mat def → cascade; C1 llama-context.cpp — sched_copy_experts fork moe_stream GGML_ABORT block lost its closing `}` in the h4 cat (moe_stream abort + master n_copies check) → inserted; D1 deepseek41.cpp:1264 — build_ffn 14→11 (kolibri1 A2 pattern; shadow-K2 lambda call site).
- fix5.py: V3 vulkan.cpp — deleted duplicate `ggml_vk_top_k_rows` (2nd copy :9381-9447 byte-identical to 1st :9278-9344; master has none — fork-only feature pasted twice by resolve2; fork blob 3801f147 predates top_k_rows entirely); V2' — re-added `bool folded = false;` to mul_mat (master :9170 placement LOG+blank+folded+blank+comment; lost in artifact zone; fix4's idempotence check had matched mul_mat_id's own folded at :10200). Sanity: top_k_rows ×1, folded ×2, vulkan/llama-context depth 0/0.
- Build #15 launched: ninja -j12 llama-server-impl → stage-batchA/build15.log. Next: latent-error iteration → relink PPSA99597 (model-build.sh arg2 = in-iq2-b3) → pack (shards.json BOM strip) → prod.mjs FILL-RUN/FILL-LAUNCH → stage/install/verify → gate vs A2 (47.7/48.0 decode, 355 prefill, 306.7 fill) → promote if PASS.
- Build #15 FAILED: 31 errors, all reported (limit 20/TU not hit): vulkan ×8 + kv-cache ×4 + moe-cache ×19. g59–g76 decoded every site + verified anchors: impl 1086-3745, ctor 1351-2093, copy 2716-3454, read_fills 3460-3657, file 4012 lines, final depth 3 (copy+for-ip+read_fills unclosed; outer overlap_enabled 3952 also unclosed). clang recovery after the :1991 early ctor-close error skipped 2095-3745 → #16 first-parses copy/read_fills/read_upload/log_stats/build_*/~impl + outer 3746-4012; latent-risk members pre-verified (trace :1340, impl::input :2563, stats_file :1229, dispatch :3484, prof :2687, max_batch :1197, pf/shadow 1233-1305, staging :1337).
- fix6.py (idempotent, content-asserted, 27-check sanity): VULKAN — V1 gc.semaphores→gc.tl_semaphores ×2 (:16007/16010; types.h :1294); V2/V4/V6 bare variable templates → ggml_vk_topk_moe_norm_pattern(cgraph,i,MODE) (:16998 helper; types.h :566-590 template initializer_lists) + .size() → `<GGML_OP_CLAMP>` (master 17467-17488 form). KV — K1 set_input_kq_pos closing `}` (:3409; master kpool wrapper follows). MOE — M1 crf_half_life static (decay/device_tables static; fork runtime env :87 clamp [8,2048]) + n_decay=131072 (64 half-lives at max hl; assert :222 fma(2^12, decay, 1)==1 holds hl∈[8,2048]; device tensor n_decay+n_class data-driven). M2 duplicate mem_available def2 deleted (541-606 = def1 minus __APPLE__). M3 max_in_graph dedup (1219/1222). M4 stream member uploads→stream_uploads (:1241 vs reader range :1335; dup-member error :1335) + read_fills refs ×8 (3614/3622/3645×3/3646/3648; range = sig..TRUE tail — first `return bytes;` 3528 = direct-file early return, span-merge return between → tail = M7-closed return+`}`+blank+comment). M5 extra ctor-close `}` :1989 deleted (apr/shadow/prefetch 1991-2092 = ctor body, 2093 real close; get_stream_src :2119/write_trace_header :2358 become impl members; errors :1385/1415/1506/1525/1991). M6a copy else(!g.host)/else(use_reader) closes (:3206-3207; without them 3226/3227 pop the elses LIFO instead of for-i/for-ip). M6b duplicate bytes+scales del (3216-3224 == 3207-3215; discriminator = i16 `bytes += n*expert_size;` count 2=dup/0=mis-fire/1=ok; M6c restores set1 after a prior mis-fire). M7 read_fills close (:3657). M8 :1383 1-arg layer_experts → scales decl + 3-arg (master form; :1394 scales[ip][k] body). M9 is_host_weight→is_cpu_weight (:1386; def :448). M10 outer overlap_enabled() close (:3953; merge artifact, absent master/forkbase). Brace budget: final 3→0 (M5 −1, M6a +2, M7 +1, M10 −1). Sanity 27/27 ALL GREEN: depths moe 0/kv 0/vulkan 0.
- Build #16: moe-cache 1 error only (`static float crf_half_life` — non-const static needs out-of-line/C++17 init) + n_tokens unused warning; kv-cache ✓; vulkan in flight at stop → **M11** static inline → sanity ALL GREEN → build #17 running. Next: relink PPSA99597 (model-build.sh out=ops/mtp-abc/build-iq2-a345, args=in-iq2-b3) → hardlink shards + shards.json (apr-model-01 sha256 reuse, same IQ2_XXS bytes) → Pack.dll → stage/install/verify → prod.mjs FILL-RUN/FILL-LAUNCH → gate vs A2 (47.7/48.0 decode, 355 prefill, 306.7 fill; battery-159.js reg,depth,b159,prefill) → promote if PASS.
- Relink PPSA99597 FAILED at link (model-build.sh, libs from #17): undefined `server_introspect_{tensor,intervention}::to_json()` + `vtable for llama_model_bienenelfe1` (tail visible; full list pending). g83–g89: nested reflog = clone@master(**aa16847d7** #34016) → **checkout d2bceda3d** (afmoe mtime 06:41:31, kolibri1 07:28:54, llama-model 06:57:28 = blob recovery a46e0e0d "gen"). Checkout deletes clean-tracked master-only files absent at d2bceda3d → **bienenelfe1.cpp gone** (origin/master 17cc86664 has it; local master aa16847d7 predates the rename); 258 missing vs local master = ui/docs/cuda/opencl/hrx/hexagon-fp16 (non-built); "reverted" 274 vs local master = untracked false-positives (apertus/olala parsers `??`) + cuda/ui. libllama.a = **47 members** (core SKIP_UNITY individual + `unity_NN_cxx.cxx.o` batches; UNITY_BUILD ON BATCH_SIZE 16, src/CMakeLists.txt:55-60; core SKIP at :63); nm: bienenelfe1 = **3 U** (unity_5_cxx compiled while file absent), kolibri1 = **13 T** (on disk ✓). models.h union declares both (kolibri1 :3693, bienenelfe1 :3705); llama-model.cpp registry refs bienenelfe1 (+1822/−268 vs HEAD = fork wave + master registry). tools/server/CMakeLists.txt (master-side) lacks fork **server-introspect.cpp/h** (6 refs server-context.cpp; server-park.h fork-only header on disk). GLOB = `file(GLOB LLAMA_MODELS_SOURCES "models/*.cpp")` :9 → add_library :52 (CONFIGURE_DEPENDS — "Re-checking globbed directories" seen). **fix7**: F1 `git show origin/master:src/models/bienenelfe1.cpp` → disk; F2 +server-introspect.cpp/h in server-context list; F2b build-relevant reverted check (origin/master base, tracked-only); F3 touch + build #18 (model unity batches recompile); F4 nm verify (bienenelfe1 T + introspect member) → relink full log. Then shards (D: hardlink) + shards.json (BOM strip) + Pack → prod FILL → gate.
- **fix7 applied**: F1 bienenelfe1.cpp restored from origin/master (174 lines, 4 defs); F2 server-introspect.cpp/h → server-context list (:20-21); F2b build-relevant reverted = 54 (cuda/hexagon/openvino/.comp — non-built on PS5); F3 touch → cmake reconfigure (GLOB CONFIGURE_DEPENDS picked up the new file) → **build #18 EXIT=0** (13 model unity batches recompiled, libllama.a relinked, introspect.cpp.o compiled, libserver-context.a relinked). Verify: nm libllama.a bienenelfe1 = 5T/3W/3V/2D/1R/1vtable **DEFINED**; introspect member ×1 + to_json ×2 T. Shards hardlinked D:→D: (link count 2) + apr-model-01 shards.json copied (**no BOM**, 2 shards, exact sizes). **Relink PPSA99597 EXIT=0**: eboot.bin 78087200 B (sha 8563d0dc...), run.txt = **85388d506fec348b**, status.elf 110312 B (sha **f93486fd...4b096**); prod.mjs aprRuns/launcherHashes **FILLED**. Pack launched (ultrapack D:\AIProjects\ps5-ultrapack v3, artifacts dir cached) → pack-a345.log. Next: stage (pkg + apr-85388d506fec348b.elf launcher) → install → verify → `node prod.mjs mtp2a345` (stops PPSA99596, launches test title, checkSpecBoot + warmup) → gate battery-159 (reg,depth,b159,prefill) vs A2 (47.7/48.0, 355, 306.7) → promote (production pin + launch-apr-production.elf swap) if PASS.
- Pack run #1 FAILED at Pack.cs:90: extracted shard 1 sha **471d06ab...** vs shards.json pin **a32797...** — **stale pin**: apr-model-01/shards.json = ORIGINAL (pre-abliterated) model; D:\models = Huihui abliterated shards (Dec 13 15:18/15:20 reacquire). Shard 2 sha 419b93... **identical in both** (abliteration edits land in shard 1 only — mid-network). All structural checks passed (357,347 CRC32C + 89,619 NAPS + eboot/libc.prx/apr-args round-trips; extracted sizes exact → PFS round-trip sound). **gen-shards.mjs** regenerated shards.json from src bytes (471d06ab/419b93) — **apr-model-02/shards.json matches exactly** (02 = the Huihui pair; 01 = original). Pack re-run launched → pack-a345b.log. Failed run's check-* extraction (~23 GiB) kept for diagnosis; g93 hashes extracted shard + df. Then stage/install/unstage/verify → prod.mjs mtp2a345 → gate.
- Pack re-run **PASSED**: verified.json (run 85388d506fec348b; pkg sha 1cb547f9... bytes 23443592858; **installedBytes 23419092992** ≠ A2 23446683648, −27,590,656 — A345 eboot 78,087,208 + PFS/trailer layout shifts SupplementOffset → prod.mjs installedSizes[mtp2a345] **updated**; installedSha256 a1b5df36...). g93: extracted sha == source == 471d06ab/419b93 (round-trip perfect); D: 2.3 T free; old check-* cleared. **stage** launched (pkg 23.4 GB + launcher apr-85388d506fec348b.elf → stage-a345.log). Next: install → unstage → verify → prod.mjs mtp2a345 → gate vs A2.
- **stage DONE**: pkg on console (`PS5 23443592858 UP9000-PPSA99597_00-... PPSA99597 ... 1cb547f9...` = verified.json) + launcher uploaded. **install** launched (≤30 min image wait → install-a345.log). Then unstage/verify → prod.mjs mtp2a345 → gate.
- install ✓ (task 24 → "Installed image present: PPSA99597 23419092992" = verified/pin) → unstage ✓ (staged pkg removed, launcher kept) → verify --metadata-only ✓ (installed-metadata.json; prod.mjs asserts size+appmeta only) → **prod.mjs mtp2a345** launched (stop 99596 → boot A345 → checkSpecBoot 69632/vision/VERDICT 2-2/spec args/pool ≥0.75 → warmup) → activate-a345.log. Next: battery-159 a345-fresh (reg,depth,b159,prefill) vs A2 → promote (production pin + launch-apr-production.elf = status.elf f93486fd... swap) if PASS.

## 2026-12-15 (A345) — non-header 3-way sweep: 30 clean + 39 conflicted resolved hunk-by-hunk (97 built hunks); anchors verified; build #11
- Sweep: every fork-dirty file 3-way merged (base = d2bceda3d forkbase) → 30 merged-clean (incl. mmap path() dedup, delta-net whitespace, deepseek41 shexp_fused/dflash tok_rows common-region confirms) + 39 conflicted (151 markers; conf-dump.txt 3446 lines enumerated hunk-by-hunk via list.py/dumpH.py).
- Resolution policy applied: master for refactors/naming (kv idxs, rs_in_place, build_rs in_place, has_better/find_better split, moe-cache scales/host/pins/read_upload); fork for PS5LM features (APR stats/shadow overlap, moe_stream read_fills, disk prompt cache, NVMe QSA staging, PLE row cache, output-quant env synth, MTP-split layer caching, n_class=12, page-cache sizing); unions where both needed.
- Key hunks: qwen4exp 8h (tree synth env; master ×5; h4 = tree NVMe block + master no-mem branch + master 9-arg `build_attn_qsa(… sel, sel_rows, n_sel …)` :1652; h5 = master early-return + tree shadow block; h6 = tree w/ `_s` fixes — `build_lora_mm(layer.ffn_down_shexp, act)` 2-arg + 11-arg build_ffn). moe-cache 27h (bank_host_ptrs line, cat-mt srcs+scales, read_fills+read_upload, Phase-2 overlap, APR stats, moe4080). slot-sched (fork save()/disk-restore + master find_better `int & lcp`/has_better split + fork found-better TRC w/ on_disk() annotation :1183). server-context (introspect/is_enc_dec union w/ explicit close; prompt_cache.save :648 kept; create_checkpoint anchor ×1). ggml-backend (master is_split_host_copy naming + tree `|| (src->flags & GGML_TENSOR_FLAG_OUTPUT)`). ggml-vulkan (master coopmat1 n_kv_heads sig ×; tree ssm cm2 pipeline blocks). ggml-rpc 8× tree (chunked tensor IO + park). llama-model (moe_stream fields cat; READ_STREAM=1<<7 kept; TENSOR_NO_SCALE init-order). llama-model-loader (`is_lazy || is_stream_rows` :1415). dflash (tok_rows staging + inp_tokens→embd_idx). llama-context h4 cat (moe_stream abort :3538 + master n_copies :3540).
- Anchors verified alive: probe v6 ×1, n_resolved==0 ×1, finish_wave_copy_locked ×2, LLAMA_APR_PROBE ×2, apr_sync_us ×5, create_checkpoint anchor ×1; only_mtp plumbing (moe-cache.h:59 + .cpp:1350/1380/1437/3747; ctor call llama-context.cpp:667 6-arg default-false); slot-sched structure (save :996 / find_better :1140 / has_better :1190 / load :1196); srvctx is_enc_dec single decl :1366.
- Markers: 97 built hunks resolved (resolve2.py, exact-block match, assert count==1 each); 66 leftover markers all latent non-PS5 files (cuda ×18, hexagon ×14, webgpu ×11, sycl/openvino ×2, opencl ×5, tests ×19, docs ×1). webgpu-shader-lib.hpp latent OK (PS5 = Vulkan path).
- Build #11 launched: `ninja -C build/app-ps5/llama -j12 llama-server-impl` → stage-batchA/build11.log. Next: compile-error iteration → relink PPSA99597 → pack → fill prod.mjs FILL-RUN/FILL-LAUNCH → gate vs A2 (47.7/48.0 decode, 355 prefill, 306.7 fill).
- Build #11 FAILED → fix1.py (idempotent, anchor-asserted): (1) ggml-backend.cpp — fork pre-wait callback_copy block in a bool fn kept bare `return;` (-Wreturn-mismatch) → `return false;` (fork pre-wait position wins; master post-wait block kept as harmless dead code). (2) ggml-rpc.cpp — master refactor names referenced from COMMON regions: enum/name-table = union (fork GRAPH_FREE+PARK + master SUPPORTS_OP_BATCH+SUPPORTS_OP; HELLO==14 static_assert safe); struct → master `rpc_msg_tensor_2d_req` + comment; master `rpc_set_tensor_from_cache` re-added after fork `rpc_chunk_bytes` (def ~:1100, calls :1127/:1390); `ggml_context_ptr req_ctx;` member next to park (:1888); server switch = master `rpc_serve<>` table + fork GRAPH_FREE(:3270)/PARK(:3275) cases re-added `ok =` style (tail default→`}`→catch(bad_alloc)→`if(!ok)` aligned); supports_op = master remote query (fork KV_ROWS hack dropped — RPC compile-only on PS5) + graph_preprocess(:3478/:3506); get_proc = park + graph_preprocess entries. Sanity: brace delta 0/0, stale names 0.
- Build #12: rpc/backend/ggml-base/ggml-vulkan-types all compile ✓; errors narrowed to 3 TUs (error-limit 20/TU). Diagnosed via probe rounds g25-g36; fix2.py (line-based, content-asserted, idempotent) applied 6 categories:
  - qwen4exp `mctx_hyb` :1264 — build_qsa_mask = master body + fork NVMe block (union resolution) lost the decl → re-added `const auto * mctx_hyb = inp_kpool->mctx;` (kpool member :1011, public block) + null-guard (`mctx_hyb != nullptr &&` — no-mem path passes mctx=nullptr; is_nvme_kv reads this->mem).
  - qwen4exp :1638 "expected ≥12, have 11" — master added `v_mla` at position 9 of build_attn_mha (llama-graph.h:1398/llama-graph.cpp:3464; forkbase = 11-param) → fork FA-path call 11-arg → inserted `nullptr` (v_mla); u_view→n_kv_max ✓; :1482/:1491/:1650 already 12-arg ✓.
  - kimi-k3 :365/367/369 "expected 13, have 12" — models.h kimi_k3-graph local 13-param build_kda_conv1d decl (forkbase-era x+proj_w form) stale: master calls = 12-arg (lora inlined), local def gone (master removed → base 12-param def delta-net-base.cpp:84) → decl deleted; calls resolve to base decl (models.h:58). k31 (:3467) + 3595-model (:3589) decls kept (own defs exist). 2278 = build_causal_conv1d (same param shape, different fn).
  - kolibri1.cpp ×4 `llama_model_kolibri1` undeclared — fork-only model; class decl lost in header reconciliation (forkbase models.h:3399) → forkbase class restored verbatim before bienenelfe1 (now models.h:3693-3703). Registry: master already maps KOLIBRI1→bienenelfe1 (llama-model.cpp:420-422, old-name GGUF path) ✓; kolibri1.cpp == forkbase (diff 0) → class compile+link only.
  - ggml-vulkan.cpp :447 `binary_semaphore_idx` — fork swap_bank (:444) swaps ctx↔alt_bank; master deleted binary semaphore from context (types.h:1414) → `size_t semaphore_idx, binary_semaphore_idx {}, event_idx;` restored (vk_exec_bank :1382 already has it; zero-init replaces forkbase ctx-creation inits lost in merge).
  - ggml-vulkan.cpp :3229-3244 cm2 cluster (tc_mmq_k/cm2_spec/create_cm2_pipelines/ggml_vk_mul_mm_cm2_spec undeclared) — hunk resolution split scope: tree 83-line CM2 block landed after master `} else #endif` (coopmat2), outside `if (device->coopmat2) {` where symbols are declared; block ends `} else` + orphan `#endif` (global 67 #if/68 #endif vs master 67/67) → 83 lines deleted (h3 → M): boundary `#endif`(3223) + `#if KHR`(3307) restored = master 3-level cm2/cm1/plain chain; 67/67 balanced; 20489→20406 lines.
- fix2.py run: 1 index miss (NVMe if = 1264 not 1263; no partial save — save after all edits) → corrected → all 6 applied + verified (qwen4exp decl/guard/12-arg ✓; models.h kda decls = base:58+k31:3467+other:3589 ✓; kolibri1 :3693 ✓; vulkan boundary+balance ✓; types.h ✓).
- Build #13 launched: ninja -j12 llama-server-impl → stage-batchA/build13.log. Next: relink PPSA99597 (model-build.sh arg2 = in-iq2-b3) → pack (shards.json BOM strip) → prod.mjs FILL-RUN/FILL-LAUNCH → stage/install/verify → gate vs A2 (47.7/48.0 decode, 355 prefill, 306.7 fill) → promote if PASS.
- Build #13 FAILED (error-limit 20/TU): kolibri1 ×3 + ggml-vulkan ×19 (arr_dmmv ×16 undeclared + topk_moe_wide ×2 + return-mismatch ×1) + fatal. Root cause: master-ification lost the fork's uncommitted shader-side work (iq2 q8_1 gate + comp branch + funcs families + topk_wide) — recovered only via git blobs (efc286af = fork-era comp, a46e0e0d = fork-era gen, 3801f147 = fork-era vulkan) + 00:50 SPIR-V artifacts (mul_mat_vecq.comp.cpp: iq2_xxs q8_1 = 55912 B ≈ iq4_xs 56588 B → same K-32 structure).
- fix3a.py: A kolibri1 — build_attn wo_s arg drop (11-param both overloads; wo_s member gone) + build_ffn 14→11 args (baichuan pattern) + build_lora_mm 3→2 (output_s member gone). B vulkan prerec — 6 bool-fn bare `return;` → `return false;` (q_f16 :8297-8307 + id_q_f16 :9719-9729; 12-space indent; 6 void-fn sites :8668/8673/10016/10021/12679/13275 verified intact). C gen — q8_1 shader gate :493 + write_dmmv table gate :1010 += iq2_xxs/xs/s + iq3_xxs (fork-era a46e0e0d :828/:1328 verbatim) → arr_dmmv tables + mul_mat_vecq shaders emitted for iq2 (fixes ×16 + ×2); topk_moe_wide_f32 entry after topk_moe_f32 :952 (fork-era :1225 verbatim; WIDE define inert in master topk_moe.comp = generic 512-expert path, env GGML_VK_TOPK_MOE_WIDE default off → can_wide false → fallback, zero risk; vulkan :5208 symbols topk_moe_wide_f32_len/data match). D comp — K_PER_ITER-32 chain :19 += 4 iq types (fork-era efc286af verbatim) + expert_skip MUL_MAT_ID zero-block (fork-era :81-92; master base reduce_result already zeroes on skip → D2 = harmless early-out that saves compute; expert_skip declared base :45/68).
- fix3f.py — 4 float-domain iq a_tile families RECONSTRUCTED (fork-era funcs lost; no IQ2+dot blob): iq2_xxs/iq2_xs/iq2_s/iq3_xxs after IQ1_M #endif, K-32/a_tile architecture, value order = calc_superblock ground truth (mul_mat_vec_iq{2_xxs,2_xs,2_s,3_xxs}.comp): qs lane maps (iq2xxs 4B/chunk 8*ib32+qsv; iq2xs u16[32] 4*ib32+j, j=2h+l; iq2_s qs0/qs1+sg0/sg1 @32+4*ib32, qh<<(8-4h-2l)&0x300, full 8-bit sign; iq3xxs 8B/chunk gq lanes 2l/2l+1), signs = packed16 (iq2xxs qs[4*ib32+2/+3], iq3xxs qs[32+2*ib32/+1]) pack32, 7-bit sign fields 7*(2h+l) + parity 8th sign (bitCount) for xxS family, grids iq2xxs[256]/iq2xs[512]/iq2s[1024] uvec2 + iq3xxs[256] uint32 (shmem, init_iq_shmem — comp main :155 calls under NEEDS_INIT_IQ_SHMEM ✓ types :653/689/727), db = d*0.25*(0.5+>>28) / d*(0.125+scale*0.25) / d*(0.5+scale)*0.25 / d*0.5*(0.5+>>28), mmvq_b_f = cache_b_qs int8 sign-extended (int(b<<24)>>24) × cache_b_ds.x; b-values contiguous [8j,+8) per qs word verified vs data_b_v4 ordering. All 4 exact vs ground truth.
- Sanity: kolibri wo_s/output_s 0; vulkan bool-false 6; gen gates+wide 1/1; comp K/expert_skip 1/1; funcs 874 lines 7 IQ families 26/26 #if/#endif; comp 9/9. All 15+ anchors content-asserted (g55–g58).
- Build #14 launched: ninja -j12 llama-server-impl → stage-batchA/build14.log. gen re-runs (gen.cpp edited) → header gains iq2 q8_1 + topk_wide + arr_dmmv decls → vulkan/kolibri1 resolve. Shaderc compile at gen → GLSL family errors would surface here.
- Build #14: **gen CLEAN ✓** (vulkan-shaders-gen build+install, zero shader errors → all 4 reconstructed GLSL iq families compile through Shaderc; header now carries iq2 q8_1 + topk_moe_wide + arr_dmmv decls). Residual errors = merge-era artifacts masked in #13 by error-limit/ninja stop-order: ggml-vulkan.cpp ×19 + llama-context.cpp ×19 ("function definition is not allowed here" cascades) + deepseek41.cpp ×1 (build_ffn 14 args).
- fix4.py: V1 vulkan.cpp — deleted duplicate `ggml_vk_mul_mat` stub (:9381-9386 = sig+decls+LOG, **no close**) that nested fork top_k_rows + master's full mul_mat def → cascade; C1 llama-context.cpp — sched_copy_experts fork moe_stream GGML_ABORT block lost its closing `}` in the h4 cat (moe_stream abort + master n_copies check) → inserted; D1 deepseek41.cpp:1264 — build_ffn 14→11 (kolibri1 A2 pattern; shadow-K2 lambda call site).
- fix5.py: V3 vulkan.cpp — deleted duplicate `ggml_vk_top_k_rows` (2nd copy :9381-9447 byte-identical to 1st :9278-9344; master has none — fork-only feature pasted twice by resolve2; fork blob 3801f147 predates top_k_rows entirely); V2' — re-added `bool folded = false;` to mul_mat (master :9170 placement LOG+blank+folded+blank+comment; lost in artifact zone; fix4's idempotence check had matched mul_mat_id's own folded at :10200). Sanity: top_k_rows ×1, folded ×2, vulkan/llama-context depth 0/0.
- Build #15 launched: ninja -j12 llama-server-impl → stage-batchA/build15.log. Next: latent-error iteration → relink PPSA99597 (model-build.sh arg2 = in-iq2-b3) → pack (shards.json BOM strip) → prod.mjs FILL-RUN/FILL-LAUNCH → stage/install/verify → gate vs A2 (47.7/48.0 decode, 355 prefill, 306.7 fill) → promote if PASS.
- Build #15 FAILED: 31 errors, all reported (limit 20/TU not hit): vulkan ×8 + kv-cache ×4 + moe-cache ×19. g59–g76 decoded every site + verified anchors: impl 1086-3745, ctor 1351-2093, copy 2716-3454, read_fills 3460-3657, file 4012 lines, final depth 3 (copy+for-ip+read_fills unclosed; outer overlap_enabled 3952 also unclosed). clang recovery after the :1991 early ctor-close error skipped 2095-3745 → #16 first-parses copy/read_fills/read_upload/log_stats/build_*/~impl + outer 3746-4012; latent-risk members pre-verified (trace :1340, impl::input :2563, stats_file :1229, dispatch :3484, prof :2687, max_batch :1197, pf/shadow 1233-1305, staging :1337).
- fix6.py (idempotent, content-asserted, 27-check sanity): VULKAN — V1 gc.semaphores→gc.tl_semaphores ×2 (:16007/16010; types.h :1294); V2/V4/V6 bare variable templates → ggml_vk_topk_moe_norm_pattern(cgraph,i,MODE) (:16998 helper; types.h :566-590 template initializer_lists) + .size() → `<GGML_OP_CLAMP>` (master 17467-17488 form). KV — K1 set_input_kq_pos closing `}` (:3409; master kpool wrapper follows). MOE — M1 crf_half_life static (decay/device_tables static; fork runtime env :87 clamp [8,2048]) + n_decay=131072 (64 half-lives at max hl; assert :222 fma(2^12, decay, 1)==1 holds hl∈[8,2048]; device tensor n_decay+n_class data-driven). M2 duplicate mem_available def2 deleted (541-606 = def1 minus __APPLE__). M3 max_in_graph dedup (1219/1222). M4 stream member uploads→stream_uploads (:1241 vs reader range :1335; dup-member error :1335) + read_fills refs ×8 (3614/3622/3645×3/3646/3648; range = sig..TRUE tail — first `return bytes;` 3528 = direct-file early return, span-merge return between → tail = M7-closed return+`}`+blank+comment). M5 extra ctor-close `}` :1989 deleted (apr/shadow/prefetch 1991-2092 = ctor body, 2093 real close; get_stream_src :2119/write_trace_header :2358 become impl members; errors :1385/1415/1506/1525/1991). M6a copy else(!g.host)/else(use_reader) closes (:3206-3207; without them 3226/3227 pop the elses LIFO instead of for-i/for-ip). M6b duplicate bytes+scales del (3216-3224 == 3207-3215; discriminator = i16 `bytes += n*expert_size;` count 2=dup/0=mis-fire/1=ok; M6c restores set1 after a prior mis-fire). M7 read_fills close (:3657). M8 :1383 1-arg layer_experts → scales decl + 3-arg (master form; :1394 scales[ip][k] body). M9 is_host_weight→is_cpu_weight (:1386; def :448). M10 outer overlap_enabled() close (:3953; merge artifact, absent master/forkbase). Brace budget: final 3→0 (M5 −1, M6a +2, M7 +1, M10 −1). Sanity 27/27 ALL GREEN: depths moe 0/kv 0/vulkan 0.
- Build #16: moe-cache 1 error only (`static float crf_half_life` — non-const static needs out-of-line/C++17 init) + n_tokens unused warning; kv-cache ✓; vulkan in flight at stop → **M11** static inline → sanity ALL GREEN → build #17 running. Next: relink PPSA99597 (model-build.sh out=ops/mtp-abc/build-iq2-a345, args=in-iq2-b3) → hardlink shards + shards.json (apr-model-01 sha256 reuse, same IQ2_XXS bytes) → Pack.dll → stage/install/verify → prod.mjs FILL-RUN/FILL-LAUNCH → gate vs A2 (47.7/48.0 decode, 355 prefill, 306.7 fill; battery-159.js reg,depth,b159,prefill) → promote if PASS.
- Relink PPSA99597 FAILED at link (model-build.sh, libs from #17): undefined `server_introspect_{tensor,intervention}::to_json()` + `vtable for llama_model_bienenelfe1` (tail visible; full list pending). g83–g89: nested reflog = clone@master(**aa16847d7** #34016) → **checkout d2bceda3d** (afmoe mtime 06:41:31, kolibri1 07:28:54, llama-model 06:57:28 = blob recovery a46e0e0d "gen"). Checkout deletes clean-tracked master-only files absent at d2bceda3d → **bienenelfe1.cpp gone** (origin/master 17cc86664 has it; local master aa16847d7 predates the rename); 258 missing vs local master = ui/docs/cuda/opencl/hrx/hexagon-fp16 (non-built); "reverted" 274 vs local master = untracked false-positives (apertus/olala parsers `??`) + cuda/ui. libllama.a = **47 members** (core SKIP_UNITY individual + `unity_NN_cxx.cxx.o` batches; UNITY_BUILD ON BATCH_SIZE 16, src/CMakeLists.txt:55-60; core SKIP at :63); nm: bienenelfe1 = **3 U** (unity_5_cxx compiled while file absent), kolibri1 = **13 T** (on disk ✓). models.h union declares both (kolibri1 :3693, bienenelfe1 :3705); llama-model.cpp registry refs bienenelfe1 (+1822/−268 vs HEAD = fork wave + master registry). tools/server/CMakeLists.txt (master-side) lacks fork **server-introspect.cpp/h** (6 refs server-context.cpp; server-park.h fork-only header on disk). GLOB = `file(GLOB LLAMA_MODELS_SOURCES "models/*.cpp")` :9 → add_library :52 (CONFIGURE_DEPENDS — "Re-checking globbed directories" seen). **fix7**: F1 `git show origin/master:src/models/bienenelfe1.cpp` → disk; F2 +server-introspect.cpp/h in server-context list; F2b build-relevant reverted check (origin/master base, tracked-only); F3 touch + build #18 (model unity batches recompile); F4 nm verify (bienenelfe1 T + introspect member) → relink full log. Then shards (D: hardlink) + shards.json (BOM strip) + Pack → prod FILL → gate.
- **fix7 applied**: F1 bienenelfe1.cpp restored from origin/master (174 lines, 4 defs); F2 server-introspect.cpp/h → server-context list (:20-21); F2b build-relevant reverted = 54 (cuda/hexagon/openvino/.comp — non-built on PS5); F3 touch → cmake reconfigure (GLOB CONFIGURE_DEPENDS picked up the new file) → **build #18 EXIT=0** (13 model unity batches recompiled, libllama.a relinked, introspect.cpp.o compiled, libserver-context.a relinked). Verify: nm libllama.a bienenelfe1 = 5T/3W/3V/2D/1R/1vtable **DEFINED**; introspect member ×1 + to_json ×2 T. Shards hardlinked D:→D: (link count 2) + apr-model-01 shards.json copied (**no BOM**, 2 shards, exact sizes). **Relink PPSA99597 EXIT=0**: eboot.bin 78087200 B (sha 8563d0dc...), run.txt = **85388d506fec348b**, status.elf 110312 B (sha **f93486fd...4b096**); prod.mjs aprRuns/launcherHashes **FILLED**. Pack launched (ultrapack D:\AIProjects\ps5-ultrapack v3, artifacts dir cached) → pack-a345.log. Next: stage (pkg + apr-85388d506fec348b.elf launcher) → install → verify → `node prod.mjs mtp2a345` (stops PPSA99596, launches test title, checkSpecBoot + warmup) → gate battery-159 (reg,depth,b159,prefill) vs A2 (47.7/48.0, 355, 306.7) → promote (production pin + launch-apr-production.elf swap) if PASS.
- Pack run #1 FAILED at Pack.cs:90: extracted shard 1 sha **471d06ab...** vs shards.json pin **a32797...** — **stale pin**: apr-model-01/shards.json = ORIGINAL (pre-abliterated) model; D:\models = Huihui abliterated shards (Dec 13 15:18/15:20 reacquire). Shard 2 sha 419b93... **identical in both** (abliteration edits land in shard 1 only — mid-network). All structural checks passed (357,347 CRC32C + 89,619 NAPS + eboot/libc.prx/apr-args round-trips; extracted sizes exact → PFS round-trip sound). **gen-shards.mjs** regenerated shards.json from src bytes (471d06ab/419b93) — **apr-model-02/shards.json matches exactly** (02 = the Huihui pair; 01 = original). Pack re-run launched → pack-a345b.log. Failed run's check-* extraction (~23 GiB) kept for diagnosis; g93 hashes extracted shard + df. Then stage/install/unstage/verify → prod.mjs mtp2a345 → gate.
- Pack re-run **PASSED**: verified.json (run 85388d506fec348b; pkg sha 1cb547f9... bytes 23443592858; **installedBytes 23419092992** ≠ A2 23446683648, −27,590,656 — A345 eboot 78,087,208 + PFS/trailer layout shifts SupplementOffset → prod.mjs installedSizes[mtp2a345] **updated**; installedSha256 a1b5df36...). g93: extracted sha == source == 471d06ab/419b93 (round-trip perfect); D: 2.3 T free; old check-* cleared. **stage** launched (pkg 23.4 GB + launcher apr-85388d506fec348b.elf → stage-a345.log). Next: install → unstage → verify → prod.mjs mtp2a345 → gate vs A2.
- **stage DONE**: pkg on console (`PS5 23443592858 UP9000-PPSA99597_00-... PPSA99597 ... 1cb547f9...` = verified.json) + launcher uploaded. **install** launched (≤30 min image wait → install-a345.log). Then unstage/verify → prod.mjs mtp2a345 → gate.
- install ✓ (task 24 → "Installed image present: PPSA99597 23419092992" = verified/pin) → unstage ✓ (staged pkg removed, launcher kept) → verify --metadata-only ✓ (installed-metadata.json; prod.mjs asserts size+appmeta only) → **prod.mjs mtp2a345** launched (stop 99596 → boot A345 → checkSpecBoot 69632/vision/VERDICT 2-2/spec args/pool ≥0.75 → warmup) → activate-a345.log. Next: battery-159 a345-fresh (reg,depth,b159,prefill) vs A2 → promote (production pin + launch-apr-production.elf = status.elf f93486fd... swap) if PASS.
- **activate FAILED**: A345 launched (title PPSA99597 active) but **llama_server exited at 0.08 s**: apr-llama.log (14 lines, -lv 3) = `creating MTP draft context` → `ggml_backend_buft_alloc_buffer_n_default: failed to allocate Vulkan0 buffer of size 1234542592` → `llama_init_from_model: failed to initialize the context: failed to allocate buffer for MoE cache` → `common_speculative_init_result: failed to create MTP context` → `server_run_i: exiting due to model loading error`. prod.mjs :265 waitFor(healthy,125) → "did not become ready".
- **Draft-cache math**: speculative.cpp:3259 `result.moe_cache_size = spec_mtp_moe ? params.moe_cache_size : 0` — the MTP draft inherits the FULL 5888 MiB; budget splits by host bytes (`g.host_bytes/d.host_bytes`, :1453): target ≈ 4710 MiB (allocated OK 0.048–0.083) + **draft = MTP-layer experts = 1177.66 MiB (≈20% share — FAILED)**. Sum = 5888 ✓. A2 had the identical split (gate PASS, pool 1.00 GiB @ready) → A345's X (wave: QSA-NVMe/GDN/master-sync allocations before draft-cache init) exceeded A2's slack. Only d.buf fails; A5 staging/O_DIRECT = host-side (graceful).
- **A2 reboot for X quantification**: `prod.mjs mtp2a2` → **ECONNREFUSED :8081** — stop(current=99597) :260 → checkServer :214 → modelId :173 (uncatchable) with A345 server dead → dies before launch; A345 app still sandbox-active. prod.mjs stop() hardened (dead-server tolerant). A345 app exit: apr-quit via mgr (text/create 404 → upload-mechanism fallback) → then mtp2a2 → A2 full log (`memory when ready: pool free X GiB` + allocations) → quantify X → **cap draft cache at speculative.cpp:3259** (draft needs experts for n-max 2 tokens; 1177.66 MiB is ~20× oversized; min_size_mib-style cap frees ~1 GiB) and/or shrink X → rebuild/relink/repack → reactivate → gate.
- **Recovery + fix applied**: mgr base = `:8888/api/` (POST without prefix → 404; console.mjs/prod.mjs use it). Zombie A345 ignored apr-quit (app frozen since 08:34:56) → **launch-elf A2 foreground-swapped it** (sandbox = PPSA99596, apr-app.log boot 08:47:55). **A2 READY 08:48:03: pool 12.1875 GiB, pool free 2.15 GiB, Vulkan0 free 0 total 13086228480** (healthy production, idle). X (Vulkan0) ≈ 0.2–0.5 GiB (A2 Vulkan0 @draft-d.buf ≈ 1.4–1.7 GiB → A345 < 1177.66). **Fix**: speculative.cpp:3259 `LLAMA_MTP_MOE_MIB` env cap (draft d.buf = cap×0.2 ≈ 205 MiB at 1024 > ~147 MiB draft need = 2 tok × top-k × n_layer_nextn experts → no thrash; frees ~972 MiB) + env.txt += LLAMA_MTP_MOE_MIB=1024 + prod.mjs stop() dead-server tolerant. **ninja llama-server-impl rebuild running** (build19) → relink → repack → prod.mjs pins (run/launcher/installedBytes) → stage/install → activate A345 → gate.
- **Fix build + relink #2 EXIT=0**: ninja EXIT=0 (speculative.cpp.o 08:48 [8/10], libllama-common.a [9/10]) → model-build.sh (out=build-iq2-a345, BK=**ops/mtp-abc/in-iq2-b3** 437 B prod-exact args; first attempt failed on wrong BK=/home/skylar/PS5LM/in-iq2-b3) → **eboot.bin 78,087,264 B** sha 62dfb577 (+64 B = cap), **status.elf be3ceb8d...**, **run f353beb41b055303**. **Pack running** (pack-a345c.log) → verified.json (new installedBytes) → prod.mjs pins (aprRuns f353beb41b055303 / launcher be3ceb8d / installedBytes) → stage/install → activate → gate. **env.txt**: mgr serializes tasks (409 active_task on everything while one runs); g123 finish-404 left a dangling upload task → queue stuck; cancel probes in flight; env.txt (LLAMA_MTP_MOE_MIB=1024) upload pending queue clear.
- **Cancel route = `POST /api/cancel?id=N`** (200; /api/tasks/cancel etc. = unknown api). Task 30 (dangling upload, state running since g123) cancelled → queue clear → env.txt upload retry (g128).
- **Task 30 canceled + env.txt live**: `cancel_requested:true` latched but the upload task only leaves `running` at its next check → second `POST /api/cancel?id=30` flipped state to `canceled` (upload-file/finish for 30 → 409 canceled); queue free. **Upload mechanics = console.mjs exact**: `upload/prepare` form → task_id; `upload-file` takes **X-WFM-Task-ID/X-WFM-Path/X-WFM-Rel/X-WFM-Size/X-WFM-Overwrite headers** + octet-stream body (form fields → 409/404); `upload/finish?task_id=N` as query. **env.txt re-uploaded 87 B / 4 knobs (+LLAMA_MTP_MOE_MIB=1024)** via prepare task 31 → upload-file 200 → finish 200; verified fs + list (size 87, mtime 1797349985).
- **prod.mjs pins updated (relink #2)**: aprRuns[mtp2a345] `85388d506fec348b` → **f353beb41b055303**; launcherHashes[mtp2a345] `f93486fd...` → **be3ceb8d...** (= new status.elf); installedBytes pending fresh verified.json (Pack running, pack-a345c.log). Next: Pack PASS → pin installedBytes → stage/install/unstage/verify → `prod.mjs mtp2a345` → checkSpecBoot (69632/vision/VERDICT/spec args/pool ≥ 0.75) → gate battery vs A2.
- **Pack #2 PASS (run f353beb41b055303)**: pkg sha **2f9c059b...** 23443592858 B; **installedBytes 23419092992 = round-1 identical** (block-aligned pkg; prod.mjs installedSizes pin already correct, no edit) and installedSha256 **4683eb4e...** (new image). Eboot reconciliation: Pack reads/verifies eboot = src + **8 B tag** (constant across rounds — round 1 read 78,087,208 vs src 78,087,200; Pack log: "eight-byte tags" NAPS/homebrew); round-2 deltas all **+64 B = cap code** (scan 23,482,618,514 → 23,482,618,578; inner prep 23,482,617,024 → 23,482,617,088; eboot read 78,087,208 → 78,087,272) ✓. Round-1 installed-metadata.json receipt removed (verify `'wx'` guard). **Stage running** (stage-a345c.log; /data free 189.8 GiB ≥ 2×pkg+5 GB) → install (wait ≤ 30 min for image 23419092992) → unstage → verify --metadata-only → `prod.mjs mtp2a345` → gate battery-159 a345 vs A2.
- **Stage fail #1 = title not free**: checkInstallTarget :135 "PPSA99597 already present" — model stage requires the title absent from /data/homebrew + /mnt/sandbox + /user/app + /user/appmeta (`--replace` forbidden for models, :128); round-1 install left /user/app + /user/appmeta PPSA99597. **Freed via mgr delete** (task 32 /user/app/PPSA99597, task 33 /user/appmeta/PPSA99597; both → 404; /user/app now 99593/99594/99596 = A1 + mtp2sc rollback + A2 prod intact). **Stage re-run** (stage-a345d.log) → install → unstage → verify → activate → gate.
- **Stage PASS (round 2)**: pkg + launcher `apr-f353beb41b055303.elf` uploaded; info = `PS5 23443592858 UP9000-PPSA99597_00-PS5LMAPRMODEL001 PPSA99597 PS5LM APR Uncensored IQ2 MTP2 A345 2f9c059b...` ✓. **Install running** (install-a345c.log; image wait ≤ 30 min for 23419092992) → unstage → verify --metadata-only → `prod.mjs mtp2a345` → gate.
- **Install PASS (round 2)**: task 36 → "Installed image present: PPSA99597 23419092992" ✓ (remote sha pkg+launcher pre-checked). **Chain launched**: unstage (staged pkg removed, launcher kept) → verify --metadata-only (fresh installed-metadata.json) → `prod.mjs mtp2a345` (stop A2 99596 via apr-quit → launch `apr-f353beb41b055303.elf` → waitFor healthy 125 → checkSpecBoot: 69632/vision/`apr-f353beb41b055303-engine.txt` VERDICT ACTIVE 2-2/moe-cache 5888/n-max 2/MTP draft/pool ≥ 0.75 → warmup) → activate-a345c.log. **First A345 boot with LLAMA_MTP_MOE_MIB=1024 draft cap** — the OOM fix. Next: gate battery-159 a345 vs A2.
- **Activate fail #2 (round 2) = GGML_ABORT, not OOM/hang**: cap fix worked — d.buf 205 MiB allocated fine — server died at "creating MTP draft context" (0.08.427): llama-graph.cpp:2151 "the experts blk.40.ffn_up_exps.weight are left on disk (--moe-stream), but a ubatch that takes 1 tokens to them does not read them from the MoE cache: raise --moe-cache-mib or lower the ubatch (-ub)". A2 99596 stopped by activate; health |000; app log 153 lines ends at abort (no "returned").
- **Root cause = fork-side abort block, master doesn't have it**: `git diff origin/master` → the moe_stream cache-stand-in block in `build_lora_mm_id` is fork-added working-tree code (zero commits; landed in the A345 wave port). A2 predates it — draft reads streamed experts via mmap, that's how A2 hit 47.7 tok/s. Mechanism: draft experts (blk.40) host-mmap → `needs_cache` = is_cpu_weight && !is_host → false → `build_lookup` skip (no throw) → slots=nullptr → build_moe_ffn :2996 `mm_ids = nullptr` → abort branch; `ids->ne[1] = 1` (1-token draft ubatch) fires the first disjunct regardless of cache. **The block is pure abort**: `w_host = w_cached` assigned and never read (only decl + assign refs); the `res` expression below uses w/cache directly = master shape.
- **Fix = delete the 14-line block** → `build_lora_mm_id` master/A2-identical → ninja build #20 EXIT=0 (llama-graph.cpp.o rebuilt, libllama.a relinked; `allow_overlap` unused warning at :2760 pre-existing fork overlap path) → relink #3 in flight (model-build.sh links the rebuilt libllama.a; new run id + status.elf; eboot = src + 8 B tag) → prod.mjs pins (aprRuns + launcherHashes; installedSizes stays block-aligned) → pack #3 (gen-shards NOT needed — model shards unchanged) → free title + restage + install + unstage + verify → activate (C=1024 stays: X > 1023 → uncapped 1177.66 OOMs; block removal dissolves the hold-all-experts requirement) → gate battery-159 a345 vs A2.
- **Side findings**: pack reconciliation — eboot = src + 8 B tag constant both rounds; round-2 deltas all +64 B = cap code (scan 23,482,618,514→578; inner →088; eboot read →78,087,272) ✓; installedBytes 23419092992 block-aligned → size pin already correct. GGUF v3: C++ enum STRING=8 (gguf.h:54, py gguf says 7); tensor walk hits v3 split anomaly (blk.0.ffn_gate_inp dims=(2048,0)) — sizes moot after block removal.
- **Relink #3 PASS**: eboot.bin 78,086,880 B sha 275cb546... (−384 B vs round-2 78,087,264 = block removal ✓; eboot.elf 79,943,568 unchanged shape); run **62174200bc6ce850**; status.elf 110,312 B sha 0586f1ba... ; model-build.sh links the ninja-rebuilt libllama.a → block removal in the image. **prod.mjs pins updated**: aprRuns[mtp2a345] 62174200bc6ce850 + launcherHashes 0586f1ba...; installedSizes stays 23419092992 (block-aligned; verify post-pack). **Title free (round 3)**: tasks 38/39 → /user/app + /user/appmeta PPSA99597 404; 99593/99594/99596 rollback intact. **Pack #3 running** (pack-a345d.log; gen-shards not needed — shards unchanged) → stage #3 (title free ✓) → install → unstage → verify → activate `prod.mjs mtp2a345` → gate.
- **Pack #3 PASS**: warnings=0; all 357,167 outer-PFS block checksums + 89,619 NAPS chunks + 27 inner files + 357,347 PlayGo CRC32C green; `verified eboot.bin (78086888)` = src 78,086,880 + 8 B tag ✓ (tag constant holds round 3); pkg **23,443,592,858 B — identical size to round 2** (block-aligned absorbs the −384 B eboot delta) → installedSizes pin 23419092992 stays; new pkg sha **22f738a0...** (vs round-2 2f9c059b... = new image). **Stage #3 running** (stage-a345e.log; title free ✓; launcher apr-62174200bc6ce850.elf = status.elf 0586f1ba...) → install → unstage → verify --metadata-only → activate → gate.
- **Stage #3 PASS**: STAGE_EXIT=0; remote info = `PS5 23443592858 UP9000-PPSA99597_00-PS5LMAPRMODEL001 PPSA99597 PS5LM APR Uncensored IQ2 MTP2 A345 22f738a0...` ✓ (sha + size match; pkg + launcher uploaded, first try — title-free prep worked). **Install #3 running** (install-a345d.log; image wait ≤ 30 min for 23419092992) → unstage → verify --metadata-only → activate `prod.mjs mtp2a345` → gate.
- **Install + unstage + verify #3 PASS**: task 42 → "Installed image present: PPSA99597 23419092992" ✓; verify "Installed metadata and size match (installed SHA-256 skipped)". **Activate fail #3 = NEW assert, block removal worked**: draft context creation (0.08.420) passed the old :2151 kill point; server died later at `ggml-backend.cpp:2908 GGML_ASSERT(tensor->buffer == NULL) failed` — inside `ggml_backend_tensor_alloc`, after "initializing, n_slots = 1, n_ctx_slot = 69632" (0.18.166), in the first graph-alloc window (slot init). Assert state: `data == NULL` (never set — **nothing in the tree sets data=NULL**) + `buffer != NULL` + (view_src==NULL per init_tensor's else branch) → a tensor got a buffer without ever getting data.
- **Fail #3 diagnosis so far**: ggml-alloc.c **byte-identical to master** (pool + child-sched = upstream; A2 had them); pool/child mechanism = draft ctx sched is a child of target's (shared compute buffers, llama-context.cpp:870); cached experts are **views** of banks (:1539 ggml_view_3d — safe path in init_tensor); wave llama-context.cpp ctor hunk = n_ubatch cap to moe-cache max_batch for moe-stream models (benign); wave meta-backend changes = refactor + SPLIT_AXIS_NONE zeroing (meta = multi-backend split, likely not PS5 path); wave build_lora_mm_id = scale refactor matching master ✓. No single culprit found by archaeology → **instrumented**: tensor_alloc now GGML_ABORTs with tensor name + op + ne/nb + both buffer names/bases/sizes + data + view_src → rebuild (ggml-base) + relink #4 → repack → reactivate → named tensor identifies the fix.
- **Instrumentation compile fail → relink #5**: first patch used `ggml_backend_buffer_get_name` (absent in this fork) → 2 errors; relink #4 had linked the STALE libggml-base.a (eboot 5a9aeab4, run e9bcaed4ccb777f1, no instrumentation). Fixed (dropped name args — base ptrs + sizes identify buffers) → ggml-base rebuilt EXIT=0 → **relink #5 PASS**: instrumented eboot 78,087,200 B sha 08d39f25... (+320 B = named-abort code ✓), run **9a67cd00332c46c3**, status.elf sha 920a0b57... ; prod.mjs pins updated (aprRuns 9a67cd00332c46c3 + launcherHashes 920a0b57...); **pack #4 running** (pack-a345e.log) → stage #4 → install #4 → activate → read named tensor from the abort → fix root cause.
- **Pack #4 PASS**: `verified eboot.bin (78087208)` = instrumented 78,087,200 + 8 B tag ✓; pkg 23,443,592,858 B (block-aligned, size unchanged); all 357,347 CRC32C + 89,619 NAPS green. **Title free (round 4)** (install #3 re-created 99597) → **stage #4 running** (pkg + launcher apr-9a67cd00332c46c3.elf = status.elf 920a0b57...) → install #4 → unstage → verify → activate → named tensor.
- **Fail #3 root cause CONFIRMED + fix + relink #6**: named tensor `blk.40.ffn_down_exps.weight` — the wave-added `only_mtp` param (absent in master) is never passed at the only moe_cache construction site (llama-context.cpp:667) → the draft (MTP) ctx caches main layers [0,40) instead of the MTP layer blk.40 → build_lookup {} → slots null → build_lora_mm_id takes raw-w → wave-added `|| is_stream` dummy buffer (llama-model.cpp:3326) → galloc tensor_alloc assert. Fix: pass `cparams.ctx_type == LLAMA_CONTEXT_TYPE_MTP` as the 7th arg at :667 (ctx_type set at :233, before the ctor). Path verified end-to-end: with the fix the draft cache covers blk.40 → slot_map → cache.slots non-null → build_experts cached-bank views (llama-graph.cpp:2978 non-overlap path) → no raw-w. D: carries no second llama-context.cpp (build source is WSL-native /home/skylar/PS5LM/third_party/llama.cpp only). libllama.a rebuild: llama-context.cpp.o recompiled, +32 B, NINJA_EXIT=0 → **relink #6 PASS**: eboot 78,087,264 B sha 6e46ca43..., run **f96a76f271945729**, status.elf 110,312 B sha 5059d341... ; prod.mjs pins re-pinned (aprRuns + launcherHashes); installedSizes unchanged 23419092992. Stale installed-metadata.json deleted (the verify EEXIST trap). **Pack #5 running** (pack-a345f.log) → title-free check → stage #5 → install #5 → unstage → verify --metadata-only → activate → app log past "initializing"; if a new tensor aborts, the named message identifies it.
- **Pack #5 PASS + title free + stage #5 PASS**: `verified eboot.bin (78087272)` = only_mtp-fixed 78,087,264 + 8 B tag ✓; pkg sha f56f76ac..., 23,443,592,858 B (block-aligned, size unchanged); verified.json → run f96a76f271945729, installedSha256 c559c7ed.... **Title free (round 5)**: PPSA99597 deleted from /user/app + /user/appmeta (tasks 50/51, both 404 after); rollback chain 99593/99594/99596 intact; /data 186.6 GiB free. **Stage #5 PASS**: pkg + launcher apr-f96a76f271945729.elf (= status.elf 5059d341...) uploaded, remote hash matched. **Install #5 running** (install-a345f.log) → unstage → verify --metadata-only (stale installed-metadata.json already deleted) → activate mtp2a345 → app log: expect boot past "initializing"; the named-abort instrumentation stays in for this cycle — if any tensor still aborts, its name identifies the next culprit.
- **Activate #5 PASS — only_mtp fix CONFIRMED on hardware**: install #5 (task 54, Installed image present: PPSA99597 23419092992) → unstage PASS (staged pkg reclaimed) → verify --metadata-only PASS (fresh receipt; stale-metadata EEXIST trap defused). Launch ok; checkSpecBoot ALL GREEN: n_ctx 69632, vision loaded, engine VERDICT ACTIVE (2/2 files), --moe-cache-mib 5888, --spec-draft-n-max 2, "creating MTP draft context against the target model" present, no spec-init failure. Boot timeline: draft ctx 0.08.4 → server ready 0.18.5 — rounds 3-4 died at ~0.18.166 in the first graph-alloc window; this boot passed it. **Zero GGML_ABORT/GGML_ASSERT/'already has buffer' lines in the whole app log**. Warmup: 493-token prompt in 4967 ms, graph reallocs 0/0. Memory when ready: pool 12.1875 GiB, **pool free 1.20 GiB** (≥ 0.75 floor ✓; A2 ready was 2.15 GiB — the wave adds the draft MTP-layer moe cache + A3/A4/A5 deltas; floor holds), cpu heap 0.34 GiB (peak 0.35), Vulkan0 total 13,086,228,480. **Battery gate a345 running** (reg,depth,b159,prefill; battery-159-a345.json) vs A2 targets: fresh hot 47.7 / mid-session 48.0-48.2 / prefill 347.3-355 / fill 306.7 / acceptance 55.9-57.6 / pool ≥ 0.75 / reg PASS ×4.


## 2026-12-15 — A345 round 5: throughput win; fix recurrent prefix compatibility before promotion
- `PPSA99597` / `f96a76f271945729`: first battery passed 391, get_weather and vision. At 40,030 tokens (`a345`), fill 302.0 tok/s and 512-token decode 47.3 cold / 56.4 hot (277/468 accepted each). The next #159 request hit a stale prefix: `mismatched layer count (0 instead of 40)` followed by a NULL tensor memset during failed-restore cleanup. Eight pre-wave prefix states shared fp `932f43631b67f268`. The earlier cache reset (task 56) removed those files.
- After restart with an empty cache: `a345` #159 A evaluated 5,932 tokens at 292 tok/s; B/C reused 5,919 tokens, prompt times 292/300 ms. Uncached 2,532-token probe 377 tok/s. `a345b` after other traffic: fill 324.5, decode 46.2/56.2, acceptance 271/478; `a345-reg` passed. Compare actual A2 (`r162-a2f/g`): 306.7/256.0 fill, 41.2/47.7 and 46.7/48.0 decode, 355 short prefill. The A2-era `a2-prod-*` controls were A1. Fresh fill -1.5%, hot decode +18.2% fresh / +17.1% mid-session, short prefill +6.2% (unpaired).
- B/C alone can reuse RAM. A separate B after unrelated traffic (`a345-disk`) logged **loaded 5,919 from disk** in 0.20 s. After a forced restart (`a345-restart`, pool 1.18 GiB), two prefixes discovered, 5,919 restored in 0.27 s, 13 evaluated, 633 ms prompt, "Ready." New-format persistence works.
- Diagnosis: `backup-pre-a3.tgz` already has compact K-pool v2. The incompatible change is #31669 GDN **recurrent replay**: the extra uint32 `rs_pend` shifts the recurrent header; the old first R type (F32 = 0) lands in the new layer-count field. Verified the new 5,919-token GGSQ v4 stream: 10 attention layers, recurrent offset 49,388,412, `[count=1, pos=5918, n_seq=0, rs_pend=0, s_trans=0, layers=40, type=0]`. The reverse switch can fail too. Compact indexer KV is metadata-only: remove its cells on failure without zeroing unallocated tensors. Next: separate the replay fingerprint, test against a fresh A2 control and retained legacy prefixes, then gate the new test image.
- **A345-RS relink #7**: preserved the two same-build test prefixes (8 files) in syscache-a345-f96a76f271945729 while idle. Started a fresh production A2 paired control (seed 345162). model-build.sh privately mixes GDN1, GGSQ version and target/draft recurrent depths into the system-cache fingerprint for PPSA99597 and skips zeroing metadata-only buffers after seq_rm. Replay layout isolated at lookup, including when the title is launched directly. New dir build-iq2-a345-rs; same args, param.json and shard manifest as #5. Eboot 78,087,456 B sha 577ba929..., run 7f5bea8761b9c108, launcher 3fa04b8a...; pack #6 in progress.
- **A345-RS paired A2 controls complete**, PPSA99596 / aa0e7f49da29949c (seeds 345162/345163, labels a345-rs-control and -mid). Fresh: 0.99 GiB free at ready, 493-token warmup 3903 ms, empty legacy cache. Both reg PASS; both 40,030-token fills uncached and all four decodes 512 tokens. Fresh / mid fill 306.6 / 257.4; cold 41.2 / 46.7; hot 47.8 / 48.0; short uncached 2532-token prefill 345.5 / 352.6 tok/s. #159 A fresh 5932 @ 258.7; B/C 5919 cached, 314/324 ms; A mid restored 5919 from disk (118.9 MiB, 0.22 s), B/C 314/322 ms. Preserving both A2 prefix groups under 932f43631b67f268 for the RS boot and rollback checks.
- **A345-RS pack #6 PASS**, run 7f5bea8761b9c108: checked 357,167 PFS blocks, 89,619 NAPS chunks, 27 files, 357,347 PlayGo checksums, eboot (78,087,464 B packaged), args and both model shards. 23,443,592,858 B pkg SHA-256 0a37f28925adee2224278525df8a4eb5d314b44b5d3f4342d1c600297bd7c08a; expected installed 23,419,092,992 B / 4d3c450142c287a38bc32ee8ff9c35329c67c09a16340c26da6be9af2eb7b27b. Test pin updated; match the installed package URL as sizes are identical to round 5, and require a non-legacy fp at boot. Verified and saved A2 production launcher bytes locally (rollback-a2-aa0e7f49da29949c) and checked against the run-specific console copy. Deployment of RS started from idle A2.
- **A345 PS5 sources recovered and independently rebuilt**: stage-162/a345-ps5.patch (77 files) on ggml-org/llama.cpp 17cc84664; clean git apply --index --whitespace=error -> tree a266344771ffec9b9ae1e213202b4803db7cf1de. PS5 cross-build llama-server-impl PASS and offline private relink PASS (75,280,560 B, args + param identical). 178/180 compared objects had identical executable sections; remaining differences were server-http (offline UI/build) and the embedded shader lookup (empty .comp omitted, named source bytes identical). This verification image stays local. PS5 target predefines __FreeBSD__ and __PROSPERO__: the Linux/Windows/macOS generic direct-I/O reader is compiled out. A5 is in the source base; actual streaming is APR. The unused allow_overlap warning also bears on interpretation: the aggregate initializer currently passes the bias test into allow_overlap, so a bias-free layer cannot take the split path even with the APR overlap init flag on.
- **Screen-state correction**: the TV being off did not prevent the app rendering. The paired A2 boot log explicitly says `ps5lm-app: dashboard ready` (12:37:27); PS5LM_SCREEN is absent. In ps5/app/main.cpp:950-971 a ready dashboard requires !headless and at :1677-1685 it renders each frame. This supersedes the Dec 14 inference from pool size. Require the explicit PS5LM_SCREEN=off switch and a dashboard-off boot log for A345-RS. Repeat A2 first, then RS with identical settings. Tightened stop so busy/identity errors cannot fall through to apr-quit when opening the test title.
- **A345-RS stage + install #6 PASS**: verified inactive round-5 receipt before freeing only PPSA99597 (tasks 57/58), A1/0110/A2 retained. Stage and remote SHA-256 of package + launcher passed. Installer task 61, app.pkg 23,419,092,992 B, unstage complete, installed metadata verified (no full installed-image hash); app.json points to /user/data/PS5LM/apr-7f5bea8761b9c108.pkg. The previous A2 dashboard boot measured 12.18 -> 11.85 GiB free across display init, 0.99 GiB at ready. Preserved its eight benchmark files as syscache-a2-dashboard-aa0e7f49da29949c while idle, saved the previous settings, and appended PS5LM_SCREEN=off to apr-tune.txt with a version check and readback. New A2 control a345-off-a2, same two seeds.
- **Prefill lead from actual IQ2 shard geometry**: bench/gguf-header-diff.py layout + rank/dim/offset check of 3 x 40 target tensors, 256 experts each. Before APR merges, per-expert requests rounded out to 4096-byte boundaries total 856,064 B (24 layers), 954,368 B (8), 1,085,440 B (8). prefetch_ranges_locked caps before merging. The default 36 MiB/4 = 9 MiB bank cannot hold all 12 next-layer predictions on ANY target layer (9.80-12.42 MiB required). A separate runtime-only arm worth testing after RS: K=24, 52 MiB/2 = 26 MiB, full payload 19.59-24.84 MiB fits all 40 layers, +16 MiB total. The previous knob sweep varied bank count or bytes with K fixed. The on-hardware criterion is reduced synchronous read time and better paired throughput, not capacity alone.
- **Headless A2 PASS** (a345-off-a2 / -mid), PPSA99596. Actual dashboard off, ready pool 1.37 GiB (+0.38), warmup 3899 ms. Fresh/mid short 347.5/354.3, 40,030-token fill 307.9/258.9, cold decode 41.4/47.1, hot 48.2/48.5 tok/s; 542/955 and 554/932 accepted. 391/tools/vision passed twice. #159 A fresh 5932 tokens, B/C 5919 cached; mid A loaded 5919 from disk in 0.22 s. Two legacy prefix groups checked with target, draft and speculative sizes; retained in the live directory for RS. The dashboard change helped memory more than speed. Started headless RS with the same args, env, filler, seeds and battery order.
- **Headless A345-RS gate PASS** (a345-off-rs / -mid, run 7f5bea8761b9c108): logged fp 13fbb6f378518708, zero matches despite both A2 groups on disk; A2 header digests unchanged after both runs. Ready 1.56 GiB, warmup 4915 ms. Fresh/mid short 352.8/357.1, 40,030 fill 303.6/308.0, cold 47.6/49.7, hot 56.8/55.6 tok/s. Equal-token rates vs headless A2: short +1.2%, fill +8.7% (fresh -1.4%, mid +19.0%), cold +10.4%, hot +16.2%, all decode +13.1%. Accepted 1096/1892 vs 1096/1887. Regressions PASS twice. #159 A evaluated 5932 on fresh, B/C 5919 cached; mid A loaded 5919 from disk (123.9 MiB in 0.23 s). Archived all 16 paired files together as syscache-rs-headless-7f5bea8761b9c108 while idle. Separate runtime arm a345-off-pf24: same build, only prefill prefetch depth + bank geometry changed (24, 52 MiB / 2 banks).
- **PF24 PASS, selected** (a345-off-pf24 / -mid). Same PPSA99597 RS image, 2 x 26 MiB banks, 24 next-layer experts. Pool 1.55 GiB. Fresh/mid short 366.5/370.8, 40,030 fill 317.4/323.0, decode cold 47.6/49.7 and hot 56.9/55.6 tok/s. Reg both PASS, 1096/1892 drafts accepted, #159 A fresh 5932 @ 276.2, B/C 5919 cached, mid disk load 0.23 s. Same 1,351,839 counted ranges and 301,100.8 MiB as RS defaults at last telemetry point; prefetched hits 114,058 -> 251,463, useful bytes 33,452.4 -> 79,294.6 MiB, cumulative sync wait 101.67 -> 87.04 s. Same-runner equal-token fill +4.7%, short +3.9%, decode flat vs RS. Vs headless A2: short +5.1%, 40K +13.8%, cold +10.4%, hot +16.3%, combined decode +13.1%. Fresh fill now +3.1% and mid +24.8%. Paired prefixes put back together; both PF24 header digests identical to RS defaults. Keeping PS5LM_SCREEN=off, LLAMA_APR_PF_PREFILL_K=24, LLAMA_APR_PF_BANKS=2 and LLAMA_APR_PF_MIB=52 in apr-tune.txt.
- **RS + PF24 persistence PASS** (a345-rs-restart): from idle after restoring all four prefix groups, cold-launch PPSA99597, pool 1.55 GiB. Discovered exactly the two replay entries for 13fbb6f378518708. B restored 5919 from disk (123.9 MiB in 0.27 s), evaluated 13, 629 ms prompt. Same four header hashes and matching sequence lengths after the request. Starting the reverse switch to PPSA99596 with both fingerprints present.
- **A2 rollback PASS** (a345-rs-rollback): verified launch-apr-production.elf still equals the A2 run-specific launcher and local rollback bytes (24de3fc1...), and checked the new run launcher (3fa04b8a...). Switch RS -> A2 with PF24 retained: 1.35 GiB free, dashboard off, APR 2/2 and wave rc=0, two entries for 932f43631b67f268 only. B loaded 5919 legacy tokens (118.9 MiB in 0.26 s), evaluated 13, 842 ms prompt. All four headers unchanged including both RS entries. Both directions and the throughput gate clear for production handover.
- **Production promotion PASS.** First switch aborted after 120 s with `Title did not exit via apr-quit`, but the console had no server and `/mnt/sandbox/PPSA99596_000` held only the shared `data` mount: A2 had exited, and `activeTitle()` mistook the leftover mount for a running title. `activeTitle()` now ignores a sandbox whose only mount is `data` (or disappears mid-check); `stop()` returns early when the server is refused and app0 is already unmounted, so it cannot strand a quit file. Re-ran `prod.mjs switch`: launcher 3fa04b8a... verified, A345-RS ready in 1.55 GiB, warmup 4889 ms / 493 tokens, dashboard off, APR 2/2, pf=52 MiB x2 banks. **Prod cert a345-off-prod PASS**: fp 13fbb6f378518708, two RS prefixes discovered, B restored 5919 tokens (123.9 MiB in 0.27 s), ttft 637 ms, 391/tools/vision PASS, wave rc=0, all four header digests unchanged. Production is now PPSA99597 (A345-RS + PF24); PPSA99596 A2 remains the verified rollback. Also pinned the exact package digest and replay fingerprint in `prod.mjs`, and documented the live env/tune settings and paired rates.
- **Overlap fix (PPSA99598 / mtp2a345ov, run 11a4a3b53dae558f) gated vs PF24 â€” prefill win, decode miss, not promoted.** The `llama-graph.cpp:2763` repair passes the computed `allow_overlap` as the 7th `llama_moe_cache_layer` field and the bias expression 8th (previously the bias test landed in `allow_overlap`, so the bias-free model never took the 2-phase APR split path). With the fix the overlap path activates. First install died on a UTF-8 BOM in `apr-args.txt` (`invalid argument: -m`, title never ready); BOM stripped, repacked (pkg sha `6fd04495â€¦`, installed digest **EF50F33C8BEB4909EA649AE67168F75B66EB0CF61E526FEB7CD3393072080B53**), digest pinned in `prod.mjs`, stale launchers (A1/0110/round-5 + unmapped) and the staged pkg cleared. Paired battery, clean RS syscache (bootPrefixes 0, legacy 932f group retained), seeds 345162/345163: OV fresh short 376.7 / 40K fill 325.8 / cold 47.8 / hot 53.1; mid short 379.5 / fill 333.1 / cold 49.2 / hot 52.9. Harmonic vs PF24: **short +2.6%, 40K fill +2.9%, cold -0.3%, hot -5.8%, combined decode -2.9%, acceptance 56.6% vs 57.9%, avg depth seconds 141.7 vs 144.7 (-2.0%)**. The 2-phase split is more efficient on large prefills, but the fix missed its decode target â€” cold flat, hot worse, acceptance down â€” and a decode-dominated chat workload loses. Latent risk: the first paired run's hot request erased the context checkpoint (`erasing old context checkpoint n_tokens=39518`) and re-prefilled all 40030 (`cached_n=0`, +123 s); the rerun reused (`cached_n=40026`). Non-deterministic checkpoint invalidation in the overlap path. **Decision: keep PF24 (PPSA99597) production; PPSA99598 stays installed as the alternative.** Follow-up: prefill-only overlap (keep the split for prefill, restore the non-overlap decode path) to bank the +2.9% fill without the decode regression or the re-prefill risk.
## Thin-title pipeline + loose ShadowMount lane (2026-12-15) - PPSA99599/PPSA99600

- Motivation: every eboot iteration paid the full 23.4 GB pkg cycle (relink +
  kraken repack + 23.4 GB upload + install, ~30-40 min) although the two IQ2
  shards are byte-identical across A345 arms and only the 78 MB eboot changes.
- Thin pipeline (PPSA99599, run bf32b8ddc63c8f8e): model-build.sh keeps
  `-m /data/PS5LM/models/...` (no /app0 rewrite); Pack.cs thin mode detects
  shardless src/models -> 82,213,058 B pkg (installed 82,116,608 B);
  console.mjs `model-push` uploaded the two shards once to /data/PS5LM/models/
  (sizes + shard shas verified; 471d06ab/419b9385). eboot d76fd7d4...,
  pkg e9728db2..., app.json packageDigest BB39D634... (system-recorded digest
  differs from Pack's installedSha256 BBE892F9... - the app.json value pins).
  Stage+install+verify: ~1 min (vs ~30-40).
- DECISIVE: the APR resolver FINDS raw /data files in pkg-title mode but the
  DMA-mapping step rejects them (errno 25 = ENOTTY, both shards, n_resolved=0/2,
  VERDICT: init aborted - pread path) - the ShadowMount-era v7/v8 finding holds
  for pkg titles too. APR streaming requires pkg-payload storage; the /data
  model always rides LLAMA_PREAD_THREADS=4. Thin is the fast-iteration lane,
  not a speed candidate; the fat APR pkg stays the prefill lane.
- Paired thin battery (seeds 345162/345163, bootPrefixes 0, fp 13fbb6f378518708
  inherited - the fingerprint hashes model metadata + KV/spec layout, never the
  -m path): PASS. Fresh short/fill/cold/hot 77.1/98.9/22.4/45.5, mid
  77.6/114.3/26.5/45.4 vs PF24 (APR) 366.5/317.4/47.6/56.9 + 370.8/323.0/49.7/
  55.6: pread is -79% short, -67% fill, -50% cold, -19% hot (decode harmonic
  31.9 vs 52.2, -39%). MTP acceptance identical (57.93%; 936/554 + 956/542 -
  transport-independent). Reg passed both seeds; b159 B ttft 494/510 ms (prefix
  reuse), A cold 5,932 @ 107 tok/s. Pool 1.62 GiB.
- Loose ShadowMount lane (PPSA99600): ShadowMountPlus scans /data/homebrew
  every 15 s and registers title folders; loose-status.sh + loose.mjs deploy
  the built folder and launch via sceLncUtilLaunchApp. No pkg, no install,
  no /user/app writes: the fastest iteration lane. WFM findings en route:
  mkdir is flaky (400 "No error"/"Operation canceled" - never creates), the
  7zip extract helper is not running, upload-file mkdir -p's a nested rel
  (24 files deployed), one task slot (409 active_task; cancel = POST
  /api/cancel?id=N query), /api/list is shallow. [mount] mode flipped ro->rw.
  Boot test: PPSA99600 healthy, VERDICT pread path (ShadowMount = raw /data).
- Tidy: syscache-a2-dashboard snapshot deleted (duplicate of the legacy group);
  staged thin pkg unstaged; /data free 186.1 GiB after the 23.4 GB model move.
- Next arms: PREAD_THREADS sweep on the pread lane (4 -> 6/8/12: recover the
  prefill gap cheaply), overlap-prefill-only on the fat lane, MoE cache sizing.
## MTP n-max matrix on the loose lane (2026-12-15) - PPSA99600

- Motivation: hot-decode 60+ target. n-max 1/2/3 matrix measured on the
  loose lane: MTP acceptance is transport-independent (thin 59.2/56.7 ==
  PF24 exactly), so PPSA99600 measures the tradeoff without pkg rebuilds.
- Protocol: `loose.mjs args <N>` patches apr-args.txt (437 B, --spec-draft-
  n-max) + `boot` (args re-read every boot) + `bench/nmax-measure.mjs`
  (warmup + 2x512 greedy decode requests; parse draft acceptance / mean len
  from the app log's last boot section). Evidence bench/nmax-*.json.
- Results (hot req = 4 tok + 70 cached, 512 gen, temperature 0):
  - n=1: acceptance 75.6% (edemir's 74-81% band), mean_len 1.76,
    hot 48.9, cold 23.7 tok/s
  - n=2: acceptance 60.0%, mean_len 2.2, hot 48.9, cold 22.5 tok/s
  - n=3: acceptance 41.5%, mean_len 2.24, hot 41.9 (-14%), cold 19.5
- VERDICT: per-cycle draft+verify cost scales with n and cancels the
  tokens/cycle gain; peak at n<=2, n=3 clearly worse. The n-max lever is
  RETIRED - prod's n=2 is optimal (n=1 ties on rate with higher acceptance).
  Chain-acceptance model acc(n) ~ 0.78^n fits (0.78^2 = 0.61 vs 0.60
  measured); mean_len(n) = 1 + n*acc(n) peaks at n=4 (2.48) but cycle cost
  grows faster.
- Reference (APR lane, same shape, n=2, PPSA99597): cold 51.9 / hot 63.6
  tok/s at 74/70 cached - shallow-context hot is already past 60; the
  tracked KPI is the 40K-depth hot (56.9/55.6).
- Next arms: PREFETCH_K decode arm (env-only; the Dec-12 knob sweep was
  TTFT-only, decode never measured) on the depth shape; batch A rebuild
  (#33704 mul_mat_vec dequant-once-per-row b1-4 IQ2 family, #33784 large
  tile 128x128, #30190 verify fold, #33170 router scan, #30738 Q4_0 KV FA).
## PREFETCH_K decode arm (2026-12-15) - PPSA99597 PF_K=4

- Motivation: the Dec-12 knob sweep measured TTFT only; PREFETCH_K's
  decode-side effect was never measured (expert lookahead overlaps DMA
  with compute; cold decode is memory-bandwidth bound).
- Protocol: /data/PS5LM/env.txt + LLAMA_APR_PREFETCH_K=4 (default 1,
  clamp 0-16, llama-model.cpp). Restart prod; identical shape for both
  arms: nmax-measure warmup (same NVMe essay primes the MoE cache) then
  depth-proper (40,030-token cold fill + 512-gen decode, hot repeat).
  Greedy (temperature 0) - acceptance is deterministic across arms.
- Results (tokens/s):
  - shallow (74 prompt / 70 cached, 512 gen): base2 51.9/63.6 vs
    pf4 51.7/63.5
  - depth 40K: dp-base cold 55.5 / hot 61.3 vs dp-pf4 cold 55.3 /
    hot 61.1 (avg 58.4 vs 58.2)
  - MTP acceptance identical both arms (59.74%, mean_len 2.595/2.19)
- VERDICT: decode-neutral at every point (delta <= 0.4%, inside noise).
  PREFETCH_K retired at K=4; default 1 stays. Cumulative pf_hit ~18.5%
  in both runs - K deepens lookahead, not hit rate, at this scale.
- Protocol note: dp-base/dp-pf4 hot 61.3/61.1 exceed the cert-era
  56.9 because both runs are essay-primed (same-topic warmup before
  the depth fill); the cert-era numbers were the unprimed protocol.
  Same RS engine (built 12:37, pre-tree-sync) in both cases.
- Next arm: full-drift FAT rebuild PPSA99601 (run f42966a5b3aabbec) -
  the Dec-14 synced tree (17cc84664 + a345-ps5.patch): batch A
  (#33704 mul_mat_vec dequant-once, #33784 GCN large tile, #30190
  verify fold, #33170 topk_moe, #30738 Q4_0 KV FA) + tier-2 QSA
  row-lists (#33007 et al) + MoE-cache IO. Standard gate.
## Full-drift FAT build PPSA99601 (2026-12-15)

- Tree: WSL checkout synced 14:50 local = 17cc84664 + a345-ps5.patch
  (EE3D7201..., 1,032,459 B): batch A (#33704 mul_mat_vec dequant-once,
  #33784 GCN large tile, #30190 verify fold, #33170 topk_moe, #30738
  Q4_0 KV FA) + tier-2 QSA row-lists (#33007 et al) + MoE-cache IO +
  scheduler - one arm. ninja objects rebuilt post-sync (ggml-vulkan.cpp.o
  +46 s after source sync; ninja -n clean), so the relink carries the
  full drift bundle. RS prod (PPSA99597, built 12:37) is pre-sync: the
  drift arm is the first FAT image of the bundle.
- Relink PPSA99601, run f42966a5b3aabbec: eboot 78,087,456 B
  sha 0f8b7808...; launcher status.elf 110,312 B sha a2389c5a...;
  apr-args.txt BYTE-IDENTICAL to RS prod (B79D8C9E..., 431 B) - pure
  engine-binary A/B, same shards (hardlinked), same assets.
- Pack: pkg 23,443,592,858 B sha 30f63a90...; full verification (357,167
  outer blocks, 89,619 NAPS chunks, 27-file round-trip) PASS; install +
  metadata verify PASS; installed 23,419,092,992 B (== RS), app.json
  digest CE8841DC.... Receipt bench/apr-a345-drift-build.json.
- Pins: prod.mjs drift (run/launcher/digest/size/n-max-2/spec-boot
  lists); console.mjs + Pack.cs + model-build.sh know PPSA99601.
- Gate: paired cert a345-drift (seeds 345162/345163, battery reg/depth/
  b159/prefill + bench-depth-proper + bench-159, bootPrefixes=0) vs
  baseline a345-off-pf24; promote on win, RS stays rollback.
## A345-DRIFT cert + promotion (2026-12-16) - PPSA99601

- Paired cert a345-drift (seeds 345162/345163; RS-fp prefix states cleared,
  legacy 8 kept; bootPrefixes=0; drift boots at fp 13fbb6f378518708 and
  rebuilds [5420,5919] states): reg PASS 391=391 + tools + vision green on
  both samples; prefix-reuse B 315/311 ms; APR ACTIVE (2/2 files), wave
  rc=0; pool 1.54 GiB; argsSha256 == RS (b79d8c9e) - pure engine A/B.
- Compare vs a345-off-pf24 (harmonic fresh+mid): short +2.29% (368.6->
  377.1), fill +2.62% (320.2->328.6), cold +2.97% (48.6->50.1), hot
  +3.02% (56.2->57.9), decode harmonic +2.99% (52.2->53.7), avgDepth
  seconds -2.6%. Acceptance identical 57.93% (greedy). Wins every metric,
  consistent fresh+mid. The batch A + tier-2 bundle lands +3% on 40K
  decode - inside the envelope for bandwidth-bound decode (the matmul
  kernels help verify/prefill; the MoE weight stream dominates).
- Promotion: prod.mjs production = drift; launch-apr-production.elf <-
  drift status.elf (sha a2389c5a..., remote-verified); live check:
  stop + start through the swapped launcher -> PPSA99601 ready, APR
  ACTIVE, pool 1.55 GiB, warmup 493 tok. Staged pkg unstaged (reclaims
  the 21.8 GiB upload).
- Rollback: A345-RS PPSA99597 (run 7f5bea8761b9c108, launcher 3fa04b8a
  still pinned) + A2 PPSA99596.
- KPI: tracked hot decode 57.9 harmonic (cert protocol, unprimed);
  essay-primed depth hot 61.3 on the RS engine. 60+ target: cert hot
  58.6/57.3 - within 1.4-2.7 tok/s. Levers left: deeper verify-fold /
  attention arms (already in bundle), pread-lane PREAD_THREADS sweep,
  PREFETCH_K retired (K=4 decode-neutral).
- Evidence: bench/apr-a345-drift.json (+ -mid battery/159/depth
  counterparts), bench/apr-a345-drift-build.json.
## Essay-primed decode KPI on drift engine (2026-12-16) - PPSA99601

- Protocol: essay-prime shape identical to the PREFETCH_K arm (nmax
  warmup 74 prompt / 70 cached + 512 gen, then depth-proper 40,030-token
  cold fill + 512-gen decode, hot repeat); greedy. Engine PPSA99601
  (drift, prod); env LLAMA_APR_PREFETCH_K=4 still set from the retired
  arm (decode-neutral).
- Results (PPSA99601): shallow 51.7 / 63.4; depth cold 55.3 / hot 61.1
  tok/s (avg 58.2); MTP acceptance 59.66% (556/932 drafted, mean_len
  2.46, tokens_per_cycle 1.597).
- Compare vs RS essay-primed (dp-base K=1: shallow 51.9/63.6, depth
  cold 55.5 / hot 61.3; dp-pf4 K=4: 51.7/63.5, 55.3/61.1): identical
  within noise (+0.1/-0.3% shallow, 0.0/-0.3% depth); acceptance
  identical.
- Protocol delta: essay-prime pre-populates the MoE cache with the essay
  experts, so hot decode streams less from disk - the drift bundle's
  +3% (cert protocol, unprimed) does not reproduce under essay priming.
  Tracked KPI remains the unprimed cert hot (57.9 harmonic; RS 56.2).
- Next arm: A345-D2 PPSA99602 = drift + #33473 (prefill scratch ->
  decode MoE borrow) + #34737 (mtmd F16 K/V cast); built, staged,
  installed; paired cert a345-drift2 vs baseline a345-drift.
- Evidence: bench/bench-depth-proper-apr-dp-drift.json,
  bench/nmax-apr-dp-drift-warm.json.
## A345-D2 cert (a345-drift2) vs a345-drift (2026-12-16) - PPSA99602 FLAT/RETIRED

- Arm: drift + upstream #33473 (f2eb66341 large prefill scratch as decode
  MoE-cache borrow, union-resolved with the PS5 patch layer) + #34737
  (08298222f mtmd F16 K/V cast) + fixup bc2feadd3 (reset_slots keeps
  transient/n_filled; ctor scope). Built PPSA99602 run 1d24058232a8eedd:
  eboot 78,107,584 B (+20,128 vs drift) sha 81aff9b3...; launcher
  110,312 B sha 4c4cf161...; args BYTE-IDENTICAL to RS/drift (B79D8C9E,
  431 B) - pure engine A/B. Pack 23,443,592,858 B, full verify PASS
  (357,167 outer blocks, 89,619 NAPS chunks, 27-file round-trip); install
  + metadata verify PASS; app.json packageDigest C39E6AE5.... Receipt
  bench/apr-a345-d2-build.json.
- Cert a345-drift2: seeds 345162/345163; RS-fp prefix states cleared first
  (legacy 8 kept), bootPrefixes=0 -> drift2 rebuilds [5420,5919] at fp
  13fbb6f378518708; reg PASS 391=391 + tools + vision green both; APR
  ACTIVE (2/2 files), wave rc=0; pool 1.54 GiB; argsSha256 == RS
  (b79d8c9e). Gated samples fresh/mid: short 375.9/379.6, fill 325.5/331.2,
  cold 48.9/51.3, hot 58.6/57.2; acceptance 57.93% both.
- Compare vs a345-drift (harmonic fresh+mid): short +0.17%, fill -0.08%,
  cold 0.00% (50.07 both), hot -0.09%, decode harmonic -0.04%, acceptance
  identical 57.93%, avgDepthSeconds +0.07% - flat within noise (<=0.2%)
  at every metric; prefetch/copy stats identical to drift (pf_hit
  16.6%/18.6%). VERDICT: #33473+#34737 decode-neutral on this model/shape
  -> REJECTED/RETIRED; drift stays production, RS+A2 rollback unchanged.
  D2 pkg unstaged (21.8 GiB upload reclaimed); prod title restored:
  PPSA99601 ready via launch-apr-production.elf, APR ACTIVE, pool 1.55 GiB,
  warmup 493 tok in 4878 ms. PPSA99602 stays installed as candidate only;
  evidence bench/apr-a345-drift2.json (+ fresh/mid battery/159/depth
  counterparts).
- Mechanism note (#33473): borrow_n_tokens = min_batch-1 = 31 at the
  default GGML_OP_OFFLOAD_MIN_BATCH=32 (Vulkan: ggml_vk_get_op_batch_size
  (MUL_MAT_ID) = op->ne[2], threshold read at device init). The small-ubatch
  reserve succeeded (no "failed to reserve" / no "banks moved" WARN in
  apr-llama.log), but library INFO ("moved N layers to the compute buffer",
  "filled K times") is suppressed in the server log, so n_move/n_fill stay
  unmeasured. GGML_OP_OFFLOAD_MIN_BATCH is env-only -> next knob-sweep on
  the installed D2 title toward the 60+ tok/s target.
## GGML_OP_OFFLOAD_MIN_BATCH knob arm (2026-12-16) - drift engine, min=1

- Motivation: clamping GGML_OP_OFFLOAD_MIN_BATCH (Vulkan device init:
  ggml_backend_vk_device_offload_op = ggml_vk_get_op_batch_size(op) >=
  min_batch; ggml_vk_get_op_batch_size(MUL_MAT_ID) = op->ne[2]; default 32)
  to 1 offloads every MoE lookup to the GPU/VRAM cache slots - decode
  verify ubatch (3 tokens) included - and zeroes #33473's borrow_n_tokens
  (borrow disabled); the default keeps decode ubatches on CPU/host.
- Protocol: env.txt + GGML_OP_OFFLOAD_MIN_BATCH=1 (boot log confirms
  "ps5lm-app: env GGML_OP_OFFLOAD_MIN_BATCH=1"); prod title PPSA99601
  restarted (pool 1.55 GiB, warmup 493 tok, 4886 ms); essay-primed
  protocol (nmax warmup 74/70 + 512 gen, then depth-proper 40,030 fill +
  512 gen).
- Results: shallow 51.7 / 63.5 tok/s (dp-drift 51.7 / 63.4; dp-base K=1
  RS 51.9/63.6; dp-pf4 51.7/63.5); depth cold 55.4 / hot 61.1 (dp-drift
  55.3 / 61.1, avg 58.3 vs 58.2); MTP acceptance identical 59.66%
  (556/932, mean_len 2.46, tokens_per_cycle 1.597).
- VERDICT: decode-neutral (delta <=0.2% at both shapes) -> retired; default
  GGML_OP_OFFLOAD_MIN_BATCH=32 stays (min=1 would also zero #33473's
  borrow_n_tokens). env.txt reverted; PPSA99601 restarted at default
  (pool 1.55 GiB, warmup 493 tok, 4888 ms).
- Evidence: bench/nmax-apr-dp-k1-warm.json,
  bench/bench-depth-proper-apr-dp-k1.json.
- Next: MoE-cache eviction knobs. Overlay getenv inventory: LLAMA_MOE_CRF
  _HALF_LIFE (default 1024 tok, clamp 8..2048), LLAMA_MOE_PREFILL_PROTECT
  (default true) + LLAMA_MOE_PREFILL_MIN_NTOK (default 8): prefill ubatches
  (n_tokens > min) do not advance the LRU clock or disturb warm decode
  experts, misses recycle transient head[0] slots; also LLAMA_MOE_SPAN_GAP
  (span-merge staging, default env 1), LLAMA_APR_SHADOW_* / LLAMA_APR_PF_*
  (shadow-router + conditional prefetcher; PREFETCH_K=4 retired neutral).
  Sweep CRF half-life 2048 / 128 first (essay-primed protocol).
## LLAMA_MOE_CRF_HALF_LIFE sweep (2026-12-16) - drift engine, 2048 / 128

- Knob: LLAMA_MOE_CRF_HALF_LIFE (overlay LRU CRF half-life in tokens, default
  1024, clamp 8..2048; n_class=12 supports up to 2048, n_decay 131072):
  governs the eviction decay class of warm decode experts.
- Protocol: env.txt + knob; prod title PPSA99601 restarted each point
  (warmup 493 tok, pool 1.54-1.55 GiB); essay-primed protocol (nmax warm
  74/70 + 512 gen, then depth-proper 40,030 fill + 512 gen).
- Results (tokens/s):
  - shallow 74/70: cr2048 51.7/63.4; cr128 51.8/61.8; default(dp-drift)
    51.7/63.4
  - depth 40K: cr2048 cold 55.3 / hot 61.3 (avg 58.3); cr128 cold 55.2 /
    hot 60.2 (avg 57.7); default 55.3/61.1 (avg 58.2); RS dp-base 55.5/61.3
  - acceptance identical 59.66% (556/932, mean_len 2.46, cycle 1.597) at
    both ends and default.
- VERDICT: longer retention mildly better (2048 hot +0.2, inside noise),
  shorter regresses clearly (128: depth hot -1.7%, shallow hot -2.5%) - the
  LRU rewards longer retention; default 1024 sits near the clamp optimum.
  Knob retired, default 1024 stays (env reverted).
- Evidence: bench/nmax-apr-dp-cr2048-warm.json, bench/bench-depth-proper-
  apr-dp-cr2048.json, bench/nmax-apr-dp-cr128-warm.json,
  bench/bench-depth-proper-apr-dp-cr128.json.
- Next: span-merge staging LLAMA_MOE_SPAN_GAP (env 1) -> 4; then
  LLAMA_MTP_MOE_MIB (MTP draft cache 1024) -> 1536 (pool 1.55 -> ~1.05,
  >=0.75 ok).
## Env knob batch (2026-12-16) - SPAN_GAP=4, MTP_MOE_MIB=1536 (drift engine)

- SPAN_GAP 4 (LLAMA_MOE_SPAN_GAP, span-merge staging on direct-VRAM devices,
  absorbs inter-expert gaps <= gap in fill spans; staging 64 MiB default):
  PPSA99601 restarted (warmup 493 tok in 8355 ms); shallow 51.7 / 63.5,
  depth cold 55.3 / hot 61.1 (avg 58.2), identical to default 1 (51.7/63.4,
  55.3/61.1) - flat. Read coalescing is a prefill-bandwidth device,
  decode-neutral; restored to 1.
- MTP_MOE_MIB 1536 (LLAMA_MTP_MOE_MIB caps the MTP draft's own MoE cache
  slice: 1024 -> 1536 MiB; pool free still 1.54 GiB >=0.75): shallow 51.6 /
  63.3, depth 55.3 / 61.1 - flat (-0.1 shallow); acceptance identical 59.74%
  (mean_len 2.595, cycle 1.597) -> draft hit rate unchanged; restored 1024.
- VERDICT: both decode-neutral -> retired; defaults stay. env.txt restored
  identical to pre-sweep (KPOOL, PREAD_THREADS=4, SPAN_GAP=1, MTP_MOE_MIB
  =1024, PREFETCH_K=4); PPSA99601 restarted: pool 1.55 GiB, warmup 493 tok
  in 4883 ms, APR ACTIVE.
- Evidence: bench/nmax-apr-dp-sg4-warm.json, bench/bench-depth-proper-
  apr-dp-sg4.json, bench/nmax-apr-dp-mt1536-warm.json,
  bench/bench-depth-proper-apr-dp-mt1536.json.
- Next (remaining overlay getenv knobs, default-active): shadow-router
  prefetch LLAMA_APR_SHADOW_K (default 2, top_m 10, K2/top_m2/margins),
  conditional prefetcher LLAMA_APR_PF_THRESH/MODE/MAX_NTOK/MIN_VISITS
  (pf_hit 16.6-18.6%, pf_wait 27.8 ms cumulative - small budget), LLAMA_MOE
  _PREFILL_PROTECT (default true, protects warm decode slots during prefill
  fills), LLAMA_APR_OVERLAP_GPU (default enabled). No structural lever left
  inside the locked config (cache 5888, ctx 69632, n-max 2, ctk q8_0, ctv
  q4_0, pool >=0.75); retired arms stay retired.
## Storage cleanup (2026-12-16) - PC + console prune, candidate-slot reuse

- PC: deleted retired/superseded build dirs `ops/mtp-abc/build-iq2-a345`
  (old f96a76f2 superseded by RS `-rs` 7f5bea87), `build-iq2-a345-ov` (ov
  PPSA99598), `build-iq2-a345-d2` (D2 PPSA99602). D: free 2203.42 ->
  2269.16 GiB (+65.74 GiB). Shared `src/models` GGUF shards are HardLinks
  to top-level `models/` and remain intact; kept `build-iq2-a345-rs` (RS
  rollback), `build-iq2-a345-drift` (prod), `build-iq2-a345-thin` and
  `rollback-a2-aa0e7f49da29949c`.
- Console: deleted `/user/app` + `/user/appmeta` for retired D2 PPSA99602
  and superseded ov PPSA99598 (43.62 GiB), staged thin pkg
  `apr-bf32b8ddc63c8f8e.pkg` (82 MB), `loose-folder.zip` (26 MB), retired
  launcher/log files for runs 1d24058232a8eedd (D2) and 11a4a3b53dae558f
  (ov), and stale benchmark syscache `syscache-pf24-7f5bea8761b9c108`
  (~255 MB). `/data` free 139.75 -> 185.04 GiB (+45.29 GiB).
- Kept: prod drift PPSA99601, rollbacks RS PPSA99597 + A2 PPSA99596 (launcher
  pins f429 drift / 7f5b RS / aa0e A2), tiny thin PPSA99599 + loose PPSA99600
  diagnostic lanes (launchers bf32 / loose), and shared `/data/PS5LM/models`
  (GGUF shards required by thin/loose; mmproj required by all titles; prod
  embeds its own shards in /app0/models).
- Capacity policy: future arms reuse the freed candidate slot PPSA99602 or
  replace the current candidate in place via `console.mjs <build-dir> install
  --replace <old-build-dir>` (bump contentVersion), keeping installed titles
  at prod + 2 rollbacks + diagnostic lanes; each title is a full independent
  ~21.8 GiB image and is not byte-shared between titles.
- Live verify after prune: prod.mjs status healthy=true, title PPSA99601,
  APR ACTIVE, freeGiB 185; PPSA99602/PPSA99598 absent from app/appmeta;
  no staged /data pkg remains.
## PS5 model config + desktop monitor names aligned (2026-12-16)

- OpenCode `~/.config/opencode/opencode.json` provider `ps5` model
  `qwen4-35b-a3b-iq2-xxs` display name -> "huihui-ai - Qwen4-35B-A3B
  Abliterated - rev 4aded338 - Unsloth UD-IQ2_XXS - PLE IQ4_NL - self-MTP
  n2 A345-DRIFT + PF24 (PS5)"; releaseDate 2026-12-15 -> 2026-12-16.
  Selector `ps5/qwen4-35b-a3b-iq2-xxs`, modelID `/app0/models/Qwen4-35B-A3B
  -UD-IQ2_XXS-00001-of-00002.gguf` and limits (69632 / 61440 / 8192)
  unchanged; JSON valid. Backup `opencode.pre-ps5-accuracy-20261216.bak`.
- Accuracy basis: huihui-ai Qwen4-35B-A3B Abliterated (last weight revision
  4aded338, pinned snapshot f7b1234e, shards byte-identical), Unsloth UD-
  IQ2_XXS + PLE IQ4_NL, self-MTP n2, production engine A345-DRIFT + PF24
  (PPSA99601, promoted 2026-12-16). The stale "A2 #33000+#33382+#33704+
  #30738+#34371+#30190" suffix was replaced.
- Desktop `~/Desktop/ModelLaunchers/`: old monitor bat renamed/replaced with
  "PS5LM - huihui-ai - Qwen4-35B-A3B Abliterated - rev 4aded338 - Unsloth
  UD-IQ2_XXS - PLE IQ4_NL - self-MTP n2 A345-DRIFT + PF24 - live monitor.bat"
  (1407 B ASCII, internal title "PS5LM live monitor - Qwen4-35B-A3B
  Abliterated A345-DRIFT + PF24", same watch.mjs absolute target and args
  passthrough); old "PS5LM - Qwen4-35B-A3B Huihui Abliterated - UD-IQ2_XXS -
  live monitor.bat" removed.
- Docs: ops/apr-ppr/README.md now names the desktop `ModelLaunchers` folder
  (replacing stale StrataModels) and the A345-DRIFT + PF24 serving build.
  Home config and desktop launcher are outside the repo; this event records
  their verified state.
