# #162 reconcile note — MTP+MoE memory/perf/shaders/loader (PR #162, patches 0047–0050)

Source: `cobanov/PS5LM` PR #162 (Banan412, draft), head `3354cfac179bce201b6867770fd488615a580a79`.
Patches `0047`–`0050` target `origin/main` + `0001`–`0042`. Our tree is `d2bceda3d` + `0001`–`0108`
+ `fleet`, so they do NOT drop in; they were reconciled by hand (below) and applied on top of the
full stack. Raw patches kept here unchanged.

## Manual reconciliation applied on top of the raw patches

**0047 (mtp-moe-memory-and-leaks)** — 5 rejects resolved:
- `src/llama-memory-hybrid-idx.cpp`: added `#include <cstring>`.
- `clear(bool)`: consolidated to ONE definition placed AFTER the destructor (where
  `kpool_layout` is complete), carrying BOTH our `nvme_engine->invalidate_all()` (0107) and 0047's
  `kpool_lay->inc_valid=false; ++kpool_lay->epoch`. (Placing it earlier hit "incomplete type".)
- `src/llama-memory-hybrid-idx.h`: added `bool is_kpool_direct_view() const;` declaration.
- `src/models/qwen4exp.cpp`: build-site `inp->direct_view = mctx_hyb->is_kpool_direct_view();`.
- `n_layer_all` crash fix was already present in our stack (0043/0107/0108).

**0048 (mtp-decode-and-prefill-perf)** — 2 rejects resolved:
- `common/speculative.cpp`: added base virtual hooks `can_defer_process/flush/clear_deferred` to
  `common_speculative_impl` (the draft-mtp `override`s need them).
- `common/speculative.cpp`: draft-mtp `set_state` reset block (`pending_h_dev_row/last_h_dev_row/
  deferred_verify/pending_catchup/deferred_h0_row`).

**0049, 0050** — applied clean.

## Build environment fixes (not patch content)
- `PS5_VULKAN_ROOT=$HOME/PS5LM/.deps/native-ci-src/PS5_Vulkan` (deps live in `native-ci-src`, not
  `.deps/src`).
- `LLVM_CONFIG=/usr/bin/llvm-config-19` (llvm-21 ships no `ld.lld`; `prospero-llvm-config` honors it).
- Patch stamp refreshed atomically with the build (tools/server/* patches have fragile reverse-check
  context; the tree is already complete).

## Build + gate verdict (2026-12-12)
eboot `0ffc0d8e6bd419e7dd60022164e8c01c7702ab47474f93da6ec4d4d36db31494`, 111,911,056 B.
reg PASS; prefill-2.5k 82.1 tok/s (+14% vs 71.7); small-decode 19.3.
depth-proper cold 23.0 / hot 26.5 vs baseline 27.9–28.1 / 30.2–31.5 → **decode −4..−5, GATE-FAIL**.
Prod runs `--spec-type ngram-mod` (not MTP), so 0048 + 0047's MTP budget-split are inert; the decode
regression is from the active 0047 compact-kpool `inc_hit` rework and/or 0049 shader early-exit.
Rolled back to prod `680d46f2…`. Next: isolate (0049+0050 without 0047 `inc_hit`).
