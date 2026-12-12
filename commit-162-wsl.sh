#!/bin/bash
cd ~/PS5LM || exit 1
git config user.name  >/dev/null 2>&1 || git config user.name  'PS5LM agent'
git config user.email >/dev/null 2>&1 || git config user.email 'agent@ps5lm.invalid'
git add stage-162/
echo "=== staged ==="
git status --porcelain stage-162/
git commit -q -m "#162 reconcile: MTP+MoE memory/perf/shaders/loader (0047-0050) + gate verdict

Reconciled PR #162 patches 0047-0050 onto the full stack (d2bceda3d + 0001-0108 + fleet).
5 rejects in 0047 (clear() consolidation, cstring, .h decl, qwen4exp assign), 2 in 0048
(base virtual hooks, set_state reset); 0049/0050 clean. Build needed PS5_VULKAN_ROOT ->
native-ci-src and LLVM_CONFIG -> llvm-config-19. Gate: prefill +14% (82.1 vs 71.7) but
depth-proper decode -4..-5 (cold 23/hot 26.5 vs 28/30.5) -> GATE-FAIL, rolled back to prod
680d46f2. Prod uses ngram-mod (not MTP) so 0048+MTP-split inert; regression from 0047
inc_hit and/or 0049 shaders. See stage-162/RECONCILE.md."
echo "commit-rc=$?"
git log --oneline -1
echo "=== push to fork ==="
git push fork main 2>&1 | tail -8
echo "push-rc=${PIPESTATUS[0]}"
