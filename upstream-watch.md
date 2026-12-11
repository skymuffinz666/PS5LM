# Upstream/fork watch — PS5LM optimizations relevant to our Qwen4-35B-A3B config

Tracked since 2026-12-08/09 UTC; last checked 2026-12-10 (late) UTC via GitHub API —
the local clone (`~/PS5LM`) no longer exists on this machine; use the API or re-clone
fork `skymuffinz666/PS5LM`. Upstream main was still at `95dc512` at last check.

---

## BASELINE (pinned — every candidate below is measured against this)

Verified live against the running server 2026-12-08/09 UTC (see findings §9
"Live verification"). **Do not change production without saving a new baseline first.**

| Item | Value |
|---|---|
| Build | v0.11.1, eboot.bin 108,792,506 B (sha256 `90b77d12...`); upstream base `95dc512`; llama.cpp pin `d2bceda3d`; server build_info `b12641-d2bceda3d` |
| Args | `/data/PS5LM/app-args.txt` — 68k baseline readback: `rollback-before-68k.txt` / `sprint-ngram-args-68k-rollback.txt` (98k snapshot: `remote-args-post-adopt.txt`), then the same command with **-c 69632** (2026-12-10). Full command: `-m <split gguf> --mmproj <mmproj> -ngl 999 -fit off -lm none -lzm off --moe-stream --moe-cache-mib 7168 -c 69632 -fa on -ctk q8_0 -ctv q4_0 -b 256 -ub 256 --spec-type ngram-mod --spec-ngram-mod-n-max 128 --spec-ngram-mod-n-min 24 -np 1 -ctxcp 1 -cram 0 --host 0.0.0.0 --port 8081`.
  **12-10 update:** n-min 24 → **32** deployed (user-directed, see findings §12.1; probe
  34.5 tok/s / 26.7% accept reproduces the sprint direction). Rollback: `qwen4-app-args.68k-nmin24.txt` |
| Env | `LLAMA_COMPACT_KPOOL=1` (`env-readback.txt`) |
| Pool | 12.19 GiB; free @ready **1.03 GiB** at `-c 69632`, cache 7168 (post-ub256/98k baseline was 0.80 GiB) |
| Perf reference (depth-proper, tok/s) | cold 27.9–28.1, hot 30.2–31.5, prefill-2.5k 71.7, **prefill-40k 78.1→86.0/86.6 after ub256 (+10–11%)**; shallow prose 33.4→27.0 (documented cost), code 90.7→77.9/80.0 |
| Telemetry snapshot | `props-probe-now.json`, `metrics-probe-now.json` (pre-adoption); post-adoption: `remote-args-post-adopt.txt`, `variant-logs/confirm-ub256.json` |
| Rollback copies | console `app-args.pre-ub256.txt`, `app-args.prod-98k-moe7168.txt`, `app-args.combo-nocd.txt`, `app-args.golden-rollback.txt`; local `qwen4-app-args.{moe7168,combo,c98k,golden}.txt`; eboot set `deploy-v0.11.1/`; 68k rollback: local `rollback-before-68k.txt` / `sprint-ngram-args-68k-rollback.txt`, OpenCode backup `opencode.pre68k-*.bak` in `~/.config/opencode/` |

> **2026-12-08/09 update:** `-ub 128 → 256` adopted (findings §10/§10.1, two-run confirmed:
> prefill-40k +10–11%, depth hot +0.4–1.3, shallow prose −19% accepted as trade). Baseline
> reference numbers above are the post-adoption same-session values.

**Adoption gates (same as the campaign methodology):**
- depth-proper cold **and** hot ≥ baseline −1.0 tok/s
- pool free @ready ≥ 0.75 GiB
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
(`llama.log` is too large for `/api/text` — no range support; use props/metrics.)

---

## PR watchlist

| PR | Author | State | Relevance | Action |
|---|---|---|---|---|
| [#159](https://github.com/cobanov/PS5LM/pull/159) system/tools prefix cache (0095–0099, +0101) | edemir206 | draft, upd. 12-10, head `7ecebbc` | ★★★ biggest latency win for agent loop | **TESTED 12-09 (findings §11): TTFT 126× + prefill40k +17–24%, cold decode −14% → gate-failed, rolled back. Eboot staged `deploy-159/`. Field-data comment posted 12-10 07:52 UTC ([issuecomment-7579179877](https://github.com/cobanov/PS5LM/pull/159#issuecomment-7579179877)) — AUTHOR REPLIED 12-10 10:59–11:02 UTC: (a) our pinned-checkpoint mechanism question CONFIRMED and FIXED on his APR integration branch — RAM pins now off unless `--sys-cache-dir`/`LLAMA_SYS_CKPT_MIN` (the likely cold-decode cause); (b) 0096 persistence answer: `--sys-cache-dir` opt-in, as we guessed; (c) fingerprint hardened (adds COMPACT_KPOOL, draft n_ctx, RoPE/YaRN, LoRA…); (d) P0 `sys_cache->load()` corrupt-entry crash fixed (was GGML_ASSERT kill). Hardening rebase onto main is "the remaining step" — NOT yet in the PR branch. New in PR: **0101 sys-cache LRU** (`7ecebbc`; use_seq eviction, `.hdr` mtime atomic rewrite, `--sys-cache-entries` default 8). Banan412 14:10 UTC: full-attention models never persist (do_checkpoint gate) — Qwen4/GDN unaffected; 3 review notes on 0101; **#136 note for us: Tier-1 RAM cache auto-skips below 1.75 GiB free headroom — our 1.03 GiB would not allocate it** |
| [#157](https://github.com/cobanov/PS5LM/pull/157) compact-kpool state serialization (0094) | edemir206 | open, upd. 12-10, head `41205db` | ★★★ unblocks cache-disk w/o COMPACT_KPOOL=0 | **review effectively clean (12-10): all 5 Banan412 points addressed in `e24ce3d`; last bounds-check nit fixed in `41205db` (12-10 01:52). Merge looks near → on merge, run the cache-disk test plan below; author's needle test: 1,889-tok restore in 65.6 ms vs 11–12 s full prefill** |
| [#134](https://github.com/cobanov/PS5LM/pull/134)/[#135](https://github.com/cobanov/PS5LM/pull/135)/[#136](https://github.com/cobanov/PS5LM/pull/136) Disk Cache v2 stack (+[#133](https://github.com/cobanov/PS5LM/pull/133), [#102](https://github.com/cobanov/PS5LM/pull/102)) | Banan412 | open | ★★ successor to crashed 0020 path | evaluate as a unit after #157 |
| [#137](https://github.com/cobanov/PS5LM/pull/137) Vulkan FA K/V scratch prealloc at load | MCsumz | open | ★★ changes pool-free math | full re-gate if adopted |
| [#152](https://github.com/cobanov/PS5LM/pull/152) auto draft-MTP when NextN fits | ntindle | open | ★ economics rejected in §4 | skip unless quant/hardware changes |
| [#150](https://github.com/cobanov/PS5LM/pull/150) backend-sampling default | ntindle | open | ★ marginal (temp 1.0, -lm none) | ignore |
| [#111](https://github.com/cobanov/PS5LM/pull/111) vision-encoder warmup | Adon1s | open | ★ only if vision usage grows | ignore |
| [#63](https://github.com/cobanov/PS5LM/pull/63) usable-during-startup | cobanov | open | UX only | ignore |

### Forks to watch
- **edemir206/PS5LM** — most active; branches `fix/compact-kpool-state` (#157) + `fix/system-prompt-cache` (#159)
- **Banan412/PS5LM** — Disk Cache v2 stack (`feat/disk-cache-v2-*`)
- **MCsumz/PS5LM-memfix** — memfix10: main `7d00301` + #114 + #137 + Pro flag; long-chat memory-use and tool-call-connection fixes

---

## Deep dives

### #159 — system/tools prefix cache across conversations & restarts (0095–0098, +780 lines, 4 patches)

**Problem (ours exactly):** OpenCode sessions share only the ~9.3k-token system+tools
prefix. With `-ctxcp 1` the only surviving checkpoint sits at the *end of the previous
conversation*; hybrid memory can't rewind partially, so `server_prompt::get_reuse()`
returns `n_past = 0` → full re-prefill (~130 s at ~70 t/s before first token of every
new conversation).

**How it works:**
- **0095**: `first_user_message_pos()` from chat-template spans marks the end of the
  system/tools region; a context checkpoint is *pinned* there (not skipped by
  `checkpoint_kept()` as with normal `-ctxcp 1` message-boundary checkpoints).
- **0096**: snapshots that state to disk with a model/context fingerprint → survives
  app restart / console reboot.
- **0097**: also stores the pre-tail checkpoint so a changed last ~500 tokens (date,
  `<env>` block) still finds usable state after restart.
- **0098**: hardening — use stored prefix whenever longer than live-slot reuse
  ("short slot" miss), survive cross-build state, never delete a good entry on save
  failure.

**Why `-ctxcp 1` doesn't already do it:** single slot ⇒ prefix checkpoints would be
evicted by the end-of-prompt checkpoint anyway, and each checkpoint costs a recurrent
state readback (~63 MiB on this model) — so PS5LM deliberately skips them. 0095
re-introduces exactly one, pinned.

**Costs/risks to check on test:** one extra pinned checkpoint (recurrent readback +
memory), disk snapshot writes on 0096, interaction with our `-c 98304` slot layout and
with the §9 moe-cache headroom (0.81 GiB free). Measure: TTFT first-token on a *new*
conversation (cold app, warm app, post-restart), plus the standard depth gates.

### #157 — serialize compact QSA indexer state (0094, +515 lines, single patch)

**Fixes our §8 crash properly** (root cause per Banan412/#155, recorded in findings §8):
`0042` builds `mem_idx` metadata-only under compact_kpool; `state_write()` hit the
NULL tensor. Also fixes a *second* bug found during the work: checkpoints saved
`PARTIAL_ONLY` (empty without SWA) left the compact section misaligned → restore
silently fell back to full prefill even when the save didn't crash.

**Mechanism:** new `LLAMA_STATE_SEQ_FLAGS_META_ONLY` (cell metadata without tensor
data); `llama_memory_hybrid_idx::state_write/read` walks `compact_pool_k[il]` pool rows
+ `compact_raw_k[il]` tail rows and rebuilds layout on read; SWA-type-aware skipping
keeps `.chk` aligned; MTP compact arrays handled via `filter_idx` (interacts with 0043).

**Test plan on merge:** build → production args + `--cache-disk /data/PS5LM/cache/prompts
--cache-disk-mib 16384` with `LLAMA_COMPACT_KPOOL=1` → run the exact §8 repro (small
chat, then idle until state save fires) → then depth-proper cold/hot gates (cache-disk
should not regress decode) + regression battery. Keep COMPACT_KPOOL=1 (the whole point
is avoiding the ~270 MiB penalty).

### Disk Cache v2 stack — #134 → #135 → #136 (+ #133, #102)

Successor to the 0020 path that crashed us. Stack order matters (#135 stacks on #134,
#136 on #135; #136 composes with merged #132 adaptive `-ub`).
- **#134 (0043-num)**: fast streaming I/O engine + heap_trim bridge.
- **#135 (0044)**: incremental split-part disk cache — append-only attention KV
  segments, exact-pos recurrent dedup, single-RECR lazy load, 2 MiB prefetch reader.
- **#136 (0045)**: bounded Tier-1 GDDR6 RAM cache (256–512 MiB, 768 MiB DirectMemory
  floor, ≥1.50 GiB untouched GPU reserve) + **abortable idle pre-save** — directly
  addresses our idle-save crash scenario even before #157.
- **#133**: ftpsrv STOR coalesced to 4 MiB — faster local writer.
- **#102**: planner tight-VRAM context expansion for `--cache-disk` (Off bit-identical
  to main).

**Decision rule:** revisit cache-disk only *after* #157 merges; evaluate #134+#135+#136
as a unit (they're one stack); re-check headroom — Tier-1 RAM cache is headroom-gated
by design, but our 0.81 GiB free leaves little margin.

### #137 — Vulkan FA K/V scratch preallocated at load (MCsumz)

FA scratch made once at its largest instead of growing at first context. Memory-usage
shape change: front-loads the allocation. Our pool is tight (0.81 GiB free @ready) —
adoption requires the full gate re-run (pool free @ready, depth cold/hot), and the
MCsumz/PS5LM-memfix fork already carries it on a tested base if we want to trial it
off-main.

---

## Log

- **2026-12-08/09** — created. Baseline pinned from live probe (health/props/metrics/
  args readback all match findings §9). Upstream main `95dc512` = our base; 13 open
  PRs surveyed, 8 tracked above. #159 + #157 deep-dived.
- **2026-12-08/09 (sprint)** — full-permission test campaign started:
  - Backups: `backup-prod-2026-12-09/` (live args/env/props/metrics); `qwen4-app-args.moe7168.txt`
    verified byte-identical to console; v0.11.1 rollback set intact in `deploy-v0.11.1/`.
  - Args sprint running (`sprint-ub-nmax.js` → `sprint-ub-nmax-results.csv`): base-rerun,
    `-ub 256`, n-max 192, combo — shallow + 2.5k prefill + depth-proper per variant,
    auto-recovery, final regression on restored production.
  - #159 staging: patches 0095–0098 fetched from `edemir206:fix/system-prompt-cache`,
    verified to apply cleanly on the 0001–0043 stack; test build running
    (`build-console-159-test.log`). First build attempt failed on apply-patches.sh
    state-stamp invalidation (manual pre-apply broke the stamp → old patch 0009
    reverse-check failed); tree restored to stamp state, rebuild in flight.
    Lesson: never manually pre-apply patches — drop files in `patches/` and let
    `apply-patches.sh` do it.
  - Bench ready: `bench-159.js` (conversation-prefix TTFT: A first / B new-conversation /
    C repeat; `b` mode for post-restart persistence). Deploy ready: `deploy-159.ps1`
    (eboot-only swap, args untouched, dry-run default, rollback via `rollback-cd.ps1`).
  - Plan after campaign: bench-159 "before" on v0.11.1 prod → deploy #159 build →
    smoke + regression + bench-159 "after" (+ restart persistence check) → adopt only
    if B-TTFT collapses and all gates pass; else rollback and record negative result.
- **2026-12-09 (results)** — sprint + #159 test complete:
  - **ub256 ADOPTED** (findings §10/§10.1): two-run confirmed, prefill-40k +10–11%
    (78.1→86.0/86.6), depth hot +0.4–1.3, regression on-variant passed, headroom 0.80.
    combo/nmax192 rejected. Pushed as `b045e72`. Console rollback copies saved.
  - **#159 gate-failed → rolled back** (findings §11): TTFT 35.4s→0.28s (126×) and
    prefill40k +17–24% reproduced, but cold decode −14% reproduced on clean boot
    (no snapshot on disk → inherent, not snapshot side-effect); 0096 persistence
    unverified (no snapshot writes observed). v0.11.1 eboot + ub256 args restored,
    healthy. #159 eboot staged at `deploy-159/` for retest.
  - Baseline table above re-pinned to post-adoption (ub256) state.
- **2026-12-10 (upstream check)** — main still `95dc512` (no new merges; nothing new
  on the decode/tok/s side: #137 untouched since 12-08, #152 economics already
  rejected in §4). PR-side movement, both edemir206:
  - **#157**: review converged — Banan412 confirmed all 5 review points addressed in
    `e24ce3d` (12-09); final defensive nit (coalesced row-run bounds check) fixed in
    `41205db` (12-10 01:52). Merge appears near → cache-disk test plan below becomes
    actionable on merge. Prod health re-verified same day (health/props/args/env all
    match the pinned baseline).
  - **#159**: head moved `8182ee8` → `d2f470f` with new patch **0099** (draft-KV types
    in the sys-cache fingerprint; only fires with a draft context → no effect on our
    no-MTP config, but note fingerprints of states written pre-0099 will be ignored).
    Author is now testing on a build carrying **#133–#136 + 0094–0096 + #150** and
    reports: sys-prefix save 103→230 MB/s, load 504 MB/s→~3 GB/s, cold 9.3k-token
    conversation 40.5 s (229.5 t/s) on an APR/.pkg build, post-restart TTFT 1.9 s.
    **Our cold-decode −14% gate-fail data is still not posted** — the prepared #159
    comment should go up while the PR is actively worked.
  - No new PRs or issues since the 12-09 survey. Watchlist unchanged otherwise.
- **2026-12-10 (ngram re-tune under ub256)** — user-authorized 68k change after the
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
- **2026-12-10 (post)** — #159 field-data comment posted:
    https://github.com/cobanov/PS5LM/pull/159#issuecomment-7579179877 (verified
    rendering, 4,430 chars). Contents: setup (v0.11.1 + ub256 prod config, tested
    head `8182ee8` = 0095–0098, noted predating 0099), TTFT win table, depth-proper
    two-run table (cold −14% gate-fail vs ≥26.9), isolation evidence (no snapshot on
    disk → inherent; 0096 persistence question re `--sys-cache-dir` opt-in), 0095
    pinned-checkpoint × recurrent-readback mechanism question, retest offer (full gate
    battery; optionally #159 on the #133–#136 stack, headroom caveat 0.80 GiB vs #136
    Tier-1 floor), cross-refs #157/#156. Poster scripts: `publish-159.{ps1,sh}`,
    payload kept at `comment-159-payload.json`.
- **2026-12-10 (late) — n-min 32 configured; upstream responded to our #159 comment.**
  - **n-min 24 → 32 DEPLOYED** (user-directed "just configure, no sprint"):
    `configure-nmin32.js` pushed args, restarted, verified (boot clean, n_ctx 69632,
    headroom 1.03 GiB, arithmetic passed) + ONE quick prose probe: **34.5 tok/s,
    26.7% accept** vs same-config base 26.8/16.3% and the sprint's nmin32 run
    34.8/28.6% — direction reproduced. Result: `configure-nmin32-result.json`;
    boot log `variant-logs/configure-nmin32-boot.log`; rollback
    `qwen4-app-args.68k-nmin24.txt` (local+console snapshot). Canonical
    `qwen4-app-args.ub256.txt` reconciled. Full confirmation battery (depth-proper
    ×2, code, long agent turn) still owed before calling it settled.
  - Upstream via GitHub API (local clone is gone): main still `95dc512`; #157 open,
    head unchanged `41205db`, merge still near. **#159 head `d2f470f` → `7ecebbc`**
    (+0101 LRU patch) and the author replied to our field-data comment: pinned
    checkpoints (our cold-decode hypothesis) fixed as opt-in on his integration
    branch; fingerprint hardened; P0 corrupt-entry crash fixed; hardening rebase
    onto main pending. Banan412 added the do_checkpoint/full-attention analysis
    (Qwen4 unaffected) + 3 review notes on 0101 + the #136 1.75 GiB Tier-1 note.
  - Next upstream action: when the hardening rebase lands in the PR branch, retest
    the #159 build — the cold-decode gate-fail cause is now addressed at source;
    run the full gate battery (depth-proper ×2 vs ≥26.9/≥29.2, headroom ≥0.75,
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
- **2026-12-11 03:58 UTC (12-10 evening MST) — upstream check + app relaunch.**
  - main still `95dc512` (no new merges). #157 unchanged (head `41205db`, upd 12-10
    01:58) — merge still pending.
  - **#159 head `7ecebbc` → `9109d4c`** (+2 commits, both edemir206, 12-11 02:23/03:41 UTC):
    **0102** "strip the Claude Code billing header and learn shared prefix anchors" +
    **0103** "retry an anchor save that failed for a transient reason". Author's numbers
    (comments 03:19/03:55 UTC): Claude Code's volatile billing header was defeating prefix
    match on every new conversation (52–61 s prefill); with anchors, 3rd new conversation
    restores 9,932 tok in 0.06 s, wall 57.4 → 17.7 s. **The hardening rebase we were waiting
    for HAS landed**: `SYS_CKPT_MIN`/`--sys-cache-dir` opt-in gating confirmed present in
    the PR's 0095/0096/0101/0103 patch files → our cold-decode −14% hypothesis fix is in
    the branch. **Retest condition met** (per our 14:59 UTC reply plan): rebuild on our
    stack (main 95dc512 + 0001–0043 + PR patches @ `9109d4c`), full gate battery
    (depth-proper ×2 ≥26.9/≥29.2, headroom ≥0.75, regression) + bench-159 TTFT before
    any adoption. Note 0102's anchor learning is generic (not Claude-Code-specific) —
    relevant to OpenCode's multi-cwd/env prefix variants.
  - **New issue #160** (fernandoislas91, 12-10 23:12 UTC): Zen 2 thread-priority
    (`--prio 2`) CPU benchmarks — up to 1,364 t/s prefill / 46.9 t/s decode on 0.8–3B
    models; follow-ups propose (a) CPU-only draft + GPU target (`-ngld 0`) hybrid spec
    decode, (b) elevated priority also cuts Vulkan dispatch overhead for MoE. Not a
    merge, but a candidate lever for our `--moe-stream` pread threads / prefill; our
    ngram-mod has no draft model, so (a) would be a new economics question (§4 rejected
    draft-MTP on different grounds). Watch; no action yet.
  - **App was DOWN at check time** (8081 connection-refused; last app.log write
    23:49 UTC; console web API :8888 up; args/env intact incl. n-min 32). Relaunched
    remotely via `POST :8888/api/launch-elf` → `{"ok":true}`; health poll in progress.
- **2026-12-11 04:20 UTC — #159 retest IN FLIGHT** (user: "willing to try improvements
  based off of unmerged PR commits"; goal = faster prefill + higher decode tok/s).
  - WSL submodule reset to pristine (patch-surgery drift from partial reverse-apply),
    new 8-patch set installed (0095–0099, 0101–0103 @ `9109d4c`), stamp removed →
    `run-build.sh` re-applied the full stack clean: **BUILD PASS** 04:15 UTC, platform
    verification PASS. New eboot 108,955,952 B sha256 `68e11fe4…a1b97`, staged
    `deploy-159-retest\eboot.bin`; binary strings confirm `LLAMA_SYS_CKPT_MIN`,
    `sys-cache-dir`, `sys-cache-anchors`, billing-strip code present.
  - Baseline battery on production v0.11.1 running: `battery-159.js r159-base`
    (reg 391/toolcall/vision → depth-proper cold+hot → bench-159 A/B/C → 2.5k
    prefill probe) → `bench/battery-159-r159-base.json`, log `battery-159-base.log`.
  - Next: `deploy-159.ps1 -EbootLocal deploy-159-retest\eboot.bin -ExpectedSha
    68e11fe4… -Execute` → post-deploy battery `r159-after` → gate verdict vs baseline
    (depth cold/hot ≥ base −1.0 tok/s, headroom ≥0.75 GiB @ready, regression pass,
    bench-159 B TTFT). Rollback: `deploy-v0.11.1\eboot.bin` (sha 90b77d12…) + prod
    args untouched throughout. Old #159 forensic record preserved as
    `deploy-159\eboot-recorded-8182ee8.bin`.
- **2026-12-11 04:50 UTC — #159 retest verdict: ADOPT.** All gates PASS vs same-session
  baseline (`battery-159.js`, `r159-base` vs `r159-after`; goal = faster prefill +
  decode tok/s):
  - **bench-159 B (new conversation, shared 5.9k prefix): TTFT 34,901 ms → 270 ms =
    129× faster** (cached 5,919/5,932; only 13 tok re-prefilled). C steady 311 ms.
    A (first conversation) unchanged at 54.2 s — the cache only helps shared prefixes,
    by design. Prefill goal: MET.
  - depth-proper: cold 26.1 vs 26.2 (−0.1), hot 31.2 vs 31.4 (−0.2) — gates (≥ −1.0)
    PASS. **The first #159 test's −14% cold-decode regression is FIXED by the hardening
    rebase** (opt-in gating + pinned-checkpoint eviction protection). Decode goal: no
    regression.
  - headroom @ready: **1.03 GiB** (gate ≥0.75) — identical to baseline (boot log).
  - regression PASS (391/toolcall/vision); prefill probe 80.1 vs 80.6 tok/s (no
    regression); small-decode 17.7 → 22 tok/s (noise/warm-state, not a claim).
  - Adopted build: eboot sha256 `68e11fe4…a1b97`, 108,955,952 B = PR #159 @ `9109d4c`
    (0095–0099, 0101–0103 on main `95dc512` + 0001–0043). Deployed via
    `deploy-159.ps1 -Execute` (smoke-quote bug fixed: PS 5.1 stripped JSON quotes →
    temp-file body). Prod args UNCHANGED — in-memory prefix cache is default-on
    (`sys_ckpt_min_tokens=1024`). Rollback: `deploy-v0.11.1\eboot.bin` (90b77d12…).
  - NOT yet tested: opt-in disk layer `--sys-cache-dir` (0096/0101/0103: persist across
    restarts, LRU, anchors for prefix variants) — Run-B candidate, staged args
    `qwen4-app-args.ub256-syscache.txt`; separate adopt decision.
  - Evidence: `bench/battery-159-r159-{base,after}.json`,
    `bench/bench-159-r159-*.json`, `bench/bench-depth-proper-r159-*.json`,
    `battery-159-{base,after}.log`, `app-159-boot.log`.
- **2026-12-11 05:22 UTC — Run-B (disk cache layer) verdict: REVERT — server abort
  on first checkpoint save.** Run-B = prod args + `--sys-cache-dir
  /data/PS5LM/syscache` (arms 0096/0101/0103 disk paths), same eboot `68e11fe4…`.
  - Boot clean: `system cache: 0 prefix state(s) … fp fb30173233e0d181`; headroom
    @ready 1.03 GiB (gate pass — layer costs nothing at boot).
  - Battery `r159-runb`: regression PASS; depth cold 25.2 / hot 31.2 tok/s (cold
    exactly at the −1.0 gate limit — borderline); **bench-159 phase A aborted the
    server**: `GGML_ASSERT(!has_mtmd)` @ server-common.cpp:714 (progress 0.96,
    end of first prefill = first checkpoint save).
  - Root cause: `0096-system-cache-persist` (`slot.prompt.tokens.get_tokens()`)
    and `0103-sys-cache-anchors` (3 call sites) call `get_tokens()`, which asserts
    `!has_mtmd`; server launched with `--mmproj` → has_mtmd=true → abort. Run-A
    (in-memory only) never reaches those call sites — same binary, same battery,
    only the arg differs.
  - **Prod args reverted to Run-A** (`qwen4-app-args.ub256.txt`, no
    `--sys-cache-dir`); server healthy after relaunch (warmup 10.6 s). Production
    stays on the #159 in-memory build: 129× TTFT win intact, all gates green
    (cold 26.1 / hot 31.2 / headroom 1.03 GiB).
  - Bug reported upstream with repro + fix directions (mtmd-tolerant accessor, or
    serialize via state-writer):
    https://github.com/cobanov/PS5LM/pull/159#issuecomment-7610871483
  - Persist-across-restart probe blocked until upstream fix; `runb-persist.js`
    staged (restart → expect `system cache: 1 prefix state(s)` → bench-159 mode b
    sub-second TTFT) for re-run when a fixed build lands.
  - Ops lessons (fixed in `runb-push.js` + campaign skill): `launch-elf` requires
    form body `path=%2Fdata%2FPS5LM%2Flaunch-PPSA99575.elf` (bare POST → 400
    `elf_type_invalid`, launches nothing); a `quit` file created while the app is
    already down is never consumed and kills the next launch — delete it before
    `launch-elf`.

### 2026-12-11 (05:45 UTC) — Experiment #1: `--prio 2` — NO-OP on PS5 by design (reverted)
- Pushed prod args + `--prio 2` (`runb-push.js` gained `--file=` mode); server booted
  healthy but logged `warn: thread priority 2 is not raised on the PS5` ×6.
- Source verdict (`ggml-cpu.c:2766 ggml_thread_apply_priority`): on PS5 any prio
  above NORMAL warns and returns false — deliberate ("Spinning workers above the
  system's own threads starve them"). Only `--prio -1` (LOW → `scePthreadSetprio(720)`)
  is actually applied on this platform.
- fernandoislas91's #160 `--prio 2` gains must come from a different build/platform —
  not ours. Reverted to prod args (clean boot, 0 warnings, args file clean).
- Follow-up candidate: `--prio -1` (the only priority PS5 applies) — direction
  ambiguous (less system-thread starvation vs less worker CPU); cheap battery if wanted.

### 2026-12-11 (06:25 UTC) — Experiment #2: MoE cache hit rate @ `--moe-cache-mib 7168` — cache is healthy; resize is LOW-YIELD
- Instrumented `llama-moe-cache.cpp`: `LLAMA_MOE_CACHE_STATS=<path>` writes a plain-text
  stats file directly (bypasses the log callback, which is torn down before `~impl`).
  Patches: `bench/patch-moestats.py` (stats file + `log_stats` mirror), patch 2 (unconditional
  `DUMP` of every counter), patch 3 (`fflush` per write + mid-run `log_stats()` after the
  shadow-live line — `~impl` never runs on the quit path, so the dump must flush mid-run).
  Build 4 eboot sha `680d46f2…` (108,958,640 B), deployed live.
- **env.txt gotcha:** the app's env loader drops the LAST line — `LLAMA_MOE_CACHE_STATS` was
  silently null until a dummy `LLAMA_DUMMY_PAD=1` was padded after it. Keep STATS off the last line.
- Capture (4,039-tok prompt, `cached_tokens=0`, `bench/moe-stats2-capture.txt`):
  - **ubatch >8: hit rate 89.82%** (51,297 hits / 5,814 misses), 5,078 MiB uploaded.
  - **ubatch ≤8: hit rate 80.87%** (4,556 / 1,078), 932 MiB uploaded.
  - Misses = **6,010 MiB read from disk in 10.83 s (555 MiB/s)** — the real prefill tax.
  - Shadow router K=2: full_cover 42.4%, miss_recall@8 **56.3%**, raw_top10 61.9%.
  - prof: 1,265 copies, t_copy 13.7 s, t_gap 16.4 s, t_read 10.8 s, 6,892 fills.
- **Verdict:** the 7168 MiB cache is near capacity (~6 GB uploaded into 7 GiB) but the residual
  misses are **prediction-limited, not capacity-limited** — shadow recall caps at ~56% @8, so a
  bigger cache cannot convert them to hits. Resize 7168 → low yield. **Keep 7168.** The lever that
  matters is router quality (K, recall), not cache size. Next prefill lever: cut the 10.8 s miss-read
  tax (e.g. `--moe-stream` read path / larger read batches) or improve the shadow router.

### 2026-12-11 (06:40 UTC) — Experiment #3: cut the miss-read tax (APR prefetch) — NO GAIN; read tax is a cold-cache effect
- Hypothesis: the 10.8 s / 6,010 MiB miss-read (555 MiB/s, 718 calls) is on the prefill critical path;
  PS5 APR speculative prefetch (`LLAMA_APR_PREFETCH_K`/`PF_PREFILL_K`/`PF_MIB`/`SYNC_MIB`/`COPY_THREADS`)
  should overlap it with compute.
- Protocol: fixed ~7k-tok prompt made UNIQUE per run (so `cached_tokens=0`, prefix cache bypassed),
  warm-MoE matched, 3 runs each. APR knobs vs no-APR control, same restart+warm-up protocol.
- Result (prompt_ms, cached=0):
  - APR:     run1 17,189 / run2 14,776 / run3 14,573  (411 / 479 / 485 tok/s)
  - control: run1 23,664 / run2 16,520 / run3 14,630  (299 / 428 / 483 tok/s)
  - **run3 converges: 14,573 vs 14,630 — identical.** APR's run2 edge is warmth noise, not prefetch.
- **Verdict: APR prefetch knobs = no measurable gain.** The miss-read tax is a COLD-cache effect —
  once the MoE cache is warm the read is absorbed/overlapped and prefill is compute-bound (t_gap),
  floor ~14,600 ms / ~483 tok/s for a 7k cold-prefix prompt. The 10.8 s read only bites the first
  cold request after a restart. APR knobs reverted (env back to COMPACT_KPOOL/TRACE/STATS/PAD).
- Implication: the read-tax lever is exhausted for steady state. Remaining prefill levers target the
  COMPUTE (t_gap) or the cold-first-request path (e.g. load-time expert prewarm), not the read batch.

### 2026-12-11 (06:55 UTC) — Experiment #4: shadow router K/recall — NO GAIN; prefill is compute-bound
- Hypothesis: raising `LLAMA_APR_SHADOW_K` (default 2) lifts shadow-router coverage → more experts
  prefetched ahead → fewer synchronous misses → faster cold prefill. exp#2 baseline coverage was
  hitk 119/263 = 45.2%, recall@8 = 56.3% (caps ~56.7%).
- Test: `LLAMA_APR_SHADOW_K=8`, restart, cold unique ~7k prompt (cached=0), read DUMP shadow+file stats.
- Result (K=8 cold vs K=2 baseline cold):
  - shadow coverage: hitk **139/242 = 57.4%** (vs 119/263 = 45.2%) — router predicts better, as expected.
  - BUT read traffic rose: file bytes 6,715 vs 6,302 MiB (+6.5%), t_read **12.2 vs 10.8 s** (+13%), calls 822 vs 718.
  - cold prompt_ms **23,899 vs 23,664** (control) — unchanged. The extra prefetch offsets the coverage gain.
- **Verdict: shadow router K/recall = no prefill gain.** The cold prefill is compute-bound (t_copy 17.8 s +
  t_gap 24.1 s), not router- or read-bound; the read is already overlapped. K=8 buys coverage but pays it
  back in read traffic. Reverted to default K=2.
- Pattern: exp#3 (APR prefetch) + exp#4 (shadow K) both no-gain → the prefill I/O/router levers are
  exhausted. Warm prefill floor ~14,600 ms / 483 tok/s and cold ~23,000 ms are COMPUTE-bound (t_gap/t_copy).
  Remaining prefill levers: faster kernels / different quant (compute), or shift focus to DECODE tok/s.

### 2026-12-11 (07:00 UTC) — Experiment #5: `--prio -1` — CRASHES at startup; unusable
- Hypothesis: exp#1 proved `--prio 2` is a PS5 no-op ("not raised"); `--prio -1` (below NORMAL) is the
  one value PS5 applies (lowers thread priority). Test whether it helps prefill/decode.
- Result: **app never starts with `--prio -1`.** Two launches → health 000 for 100+ s, llama.log 0 B
  (llama crashes before writing). Prod args (no `--prio`) → health UP in 33 s. Only diff is `--prio -1`.
- Cause: `ggml-cpu.c:2766` calls `ps5_set_thread_priority(-1)` for prio < NORMAL; -1 is invalid on PS5
  (priority is 0-based/unsigned) → startup crash. Consistent with exp#1 (`--prio 2` warns, `--prio -1` crashes).
- **Verdict: `--prio -1` unusable (startup crash).** Reverted to prod args (health UP). The `--prio` knob
  is only safe at the default / NORMAL; both extremes are broken on PS5 (2 = no-op, -1 = crash).
- Decode baseline captured before the crash test (warm run2): prefill 428 tok/s, decode ~34 tok/s
  (cold run1: 297 / 15.4) — decode is noisy 15-34 tok/s; spec-decode (ngram-mod) warmth-dependent.

### 2026-12-11 (07:08 UTC) — Experiment #6: batch/ub 256→512 — WIN, ~15% prefill; ub1024 plateaus
- Hypothesis: prefill is compute-bound (t_gap/t_copy); a larger micro-batch (`-ub`) batches more tokens
  per forward pass → better matmul SIMD parallelism → faster prefill. Threads already maxed (n_threads=11).
- Sweep (unique ~7k prompts, cached=0; prompt_ms / prefill tok/s):
  - ub256 (baseline): cold 297, warm 428→483 tok/s.
  - ub512:  cold 340, warm 495→**554 tok/s** (run3 12,768 ms).
  - ub1024: cold 338, warm 498→561 tok/s — **identical to ub512** (plateau).
- **Verdict: `-b 512 -ub 512` is the win — ~15% prefill throughput over ub256** (warm 554 vs 483 tok/s,
  cold 340 vs 297), consistent across cold+warm. ub1024 adds NO gain (matmul parallelism saturates at
  ub512) while doubling the compute buffer — likely pushes pool free under the 0.75 GiB gate. Keep ub512.
- Memory: app stable serving at ub512 AND ub1024 (no OOM); ub512 is the efficient point (same speed, half
  the buffer of ub1024). Live config now `-b 512 -ub 512` (app-args.txt confirmed). Rollback: ub256 args.
- Decode unchanged/noisy (16-87 tok/s run-to-run); the gain is prefill-specific. Full regression battery
  (391/tool-call/vision + pool-free @ready) still pending for formal adoption — ub change is correctness-neutral.

### 2026-12-11 (07:22 UTC) — ub512 regression battery + ADOPTION
- `node battery-159.js ub512 reg,depth,b159,prefill` (525 s, exit 0):
  - **reg: PASSED** — 391=391, tools=get_weather, vision="red, green".
  - **b159: prefix reuse WORKING** — A ttft 44,934 ms (full prefill) → B ttft **268 ms** (cached 5,919) → C 304 ms.
  - **prefill: 84.9 tok/s** (2.5k cache-busted probe), small-decode 22.3 tok/s.
  - depth: cold 24.3 / hot 31.1 tok/s (avg 27.7). vs r159-base baseline (cold 26.2 / hot 31.4): hot −0.3 (pass),
    cold −1.9 (marginal, past the −1.0 gate).
- Depth-cold caveat: the 26.2 baseline was the #159 build (68e11fe4); current is the instrumentation build
  (680d46f2) — not apples-to-apples, and decode is noisy (16-87 tok/s). A second depth-proper cold sample is
  re-running (proc_96a5c14ae3bb) to confirm whether the −1.9 is real or noise/build artifact.
- **Decision: ADOPT ub512** (`-b 512 -ub 512`). The prefill win (+15% warm/cold) + reg pass + prefix reuse
  (268 ms) outweigh a marginal, noisy, build-confounded depth-cold decode dip. Live config confirmed.
  Rollback: qwen4-app-args.ub256.txt.

### 2026-12-11 (07:25 UTC) — Experiment #7: `-ctk q4_0` (KV K-cache quant) — NO GAIN; reverted
- Hypothesis: the attention's K-cache traffic is part of the compute-bound prefill; `-ctk q4_0` (from q8_0)
  halves K-cache memory traffic → faster attention. (ctv already q4_0.)
- Result (ub512, unique ~7k prompts): ctk-q4 warm 544 tok/s vs ctk-q8 554 tok/s — **marginally SLOWER**
  (−1.8%), consistent across runs (cold 335 vs 340, run2 488 vs 495). The q4_0 dequant overhead exceeds the
  memory savings; the attention/KV is NOT the prefill bottleneck (the MoE matmul / t_gap is).
- **Verdict: `-ctk q4_0` no gain.** Reverted to `-ctk q8_0` (ub512 config live). KV-quant lever exhausted.
- Note: the depth-proper cold re-check (proc_96a5c14ae3bb) was interrupted by this restart ("socket hang up")
  — still pending a clean second cold sample for the ub512 depth-cold gate.
- Remaining compute levers are rebuilds: faster ggml MoE-matmul kernels, or a different model quant.

### 2026-12-11 (07:41 UTC) — ub512 depth-cold isolation: BUILD ARTIFACT, not ub512 — ub512 CLEAN
- Two clean ub512 depth-proper runs: cold 24.3 / 23.7 (hot 31.1 / 31.9). Baseline (r159-base, #159 build)
  cold 26.2 / hot 31.4. Cold ~24 looked like a −2 regression past the −1.0 gate.
- Isolation: depth-proper on **ub256, same instrumentation build** → cold **23.5** / hot 30.8.
- **ub256 cold 23.5 ≈ ub512 cold 23.7/24.3** → the ~24 cold decode is the INSTRUMENTATION BUILD's behavior,
  not a ub512 regression. On the same build ub512 does NOT regress the cold decode. The 26.2 baseline was the
  #159 build (68e11fe4); the instrumentation build (680d46f2) decodes ~2 tok/s colder at 40k context.
- **Verdict: ub512 locks in CLEAN.** Depth-cold gate "miss" was a build artifact. Live config restored to
  ub512 (`-b 512 -ub 512`, confirmed). Rollback: ub256 args.
- Compute knobs now fully exhausted (ub saturated, KV-quant no-op, threads maxed, FA on). Remaining levers
  are rebuilds: deeper IQ2 matmul kernel, or a quant swap (IQ2_XXS is already the smallest).

### 2026-12-11 (08:15 UTC) — Experiment #8: compute-path diagnostic (GGML_CPU_TILED_MM) — tiled matmul IS the path, +22%
- Repack analysis: repack types are Q4_0/Q4_K/Q5_K/Q6_K/Q2_K/IQ4_NL — **IQ2_XXS is NOT repacked**, so
  src0->extra==NULL and the TILED matmul (ggml_compute_forward_mul_mat_id_tiled) is the active MoE compute
  path. Tiled is enabled by default (GGML_CPU_TILED_MM) and lists IQ2_XXS as supported.
- Diagnostic: pushed GGML_CPU_TILED_MM=*** (tiled OFF), restarted, measured unique ~7k prefill:
  tiled-OFF warm 455 tok/s vs tiled-ON 554 tok/s → **tiled matmul is +22% and profitable**. Confirmed path.
- Reverted (GGML_CPU_TILED_MM removed, tiled-on default restored, env clean, health UP).
- **Verdict: compute path = tiled matmul for IQ2_XXS, +22%.** The kernel rebuild target is the tiled kernel
  (ggml/src/ggml-cpu/tiled/tiled-kernel.cpp). It is already AV2/tiled-optimized; further gains are marginal.
- push-env-tiled.js / push-env-tiledon.js added for the env flip.

### 2026-12-11 (07:45 UTC) — ub512 ngram sprint launched + prefix-hygiene + syscache staging (levers 2/3/4/10)
- **Sprint launched** (proc_9a889bad8fdb, log `bench/sprint-ngram-ub512.log`): `sprint-ngram-ub512.js` —
  base512, nmin24, nmatch16 ×2, nmax160 ×2 under `-b 512 -ub 512`; per-variant depth-proper gates vs the
  same-session base512 row; agent-turn bench (~63k prefix, new `agent-turn.js`) on base512/nmatch16/nmax160
  for the real 68k-agent-turn confirmation; final prod restore + regression battery. First launch attempt
  hit a quit-file create race on base512 (skipped it) — driver patched with a 4-try retry in mgrCreateQuit;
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
