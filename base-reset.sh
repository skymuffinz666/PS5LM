#!/usr/bin/env bash
# Backup current submodule tree, reset to clean d2bceda3d, re-apply the 56-patch stack.
set -euo pipefail
cd /home/skylar/PS5LM
ROOT=/home/skylar/PS5LM
llama="$ROOT/third_party/llama.cpp"
echo "=== backup current diff (skip if already saved) ==="
if [ ! -s /home/skylar/submodule-backup-20261211.diff ]; then
    git -C "$llama" diff > /home/skylar/submodule-backup-20261211.diff
    git -C "$llama" status --porcelain > /home/skylar/submodule-backup-20261211.status
fi
wc -l /home/skylar/submodule-backup-20261211.diff
echo "=== reset to clean d2bceda3d ==="
git -C "$llama" checkout --detach d2bceda3d 2>&1 | tail -1
git -C "$llama" checkout -- . 2>/dev/null || true
git -C "$llama" clean -fdq 2>/dev/null || true
git -C "$llama" log -1 --format='HEAD now %h %s'
echo "=== re-apply 56-patch stack ==="
bash scripts/apply-patches.sh "$llama" "$ROOT"/patches/*.patch "$ROOT"/patches/fleet/*.patch
echo "apply rc=$?"
echo "=== verify: stamp + a known patch applied ==="
git -C "$llama" status --porcelain | wc -l
echo "dirty files above = patched tree"
