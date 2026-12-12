#!/usr/bin/env bash
set -u
cd /home/skylar/PS5LM || exit 1
LL=third_party/llama.cpp
echo "=== counts ==="
echo "top-level: $(ls patches/*.patch | wc -l)"
echo "fleet: $(ls patches/fleet/*.patch | wc -l)"
STAMP="$(git -C "$LL" rev-parse --absolute-git-dir)/ps5lm-patches"
echo "stamp hashes: $(($(wc -l < "$STAMP") - 1))"
TMP=/tmp/k1verify
rm -rf "$TMP"
echo "=== clean worktree at base d2bceda3d ==="
git -C "$LL" worktree add --detach "$TMP" d2bceda3d >/dev/null 2>&1 || { echo "WORKTREE ADD FAILED"; exit 1; }
echo "=== apply every patch in build order (top-level sorted, then fleet sorted) ==="
fail=0; n=0
for p in /home/skylar/PS5LM/patches/*.patch /home/skylar/PS5LM/patches/fleet/*.patch; do
  n=$((n+1))
  if ! git -C "$TMP" apply "$p" 2>/tmp/k1apply.err; then
    echo "FAIL($p):"; head -3 /tmp/k1apply.err; fail=1
  fi
done
echo "applied $n patches, fail=$fail"
echo "=== k1 present in clean tree? (storage-buffer read in types.glsl) ==="
grep -c 'iq_grid\[IQ2XXS_GRID_OFFSET' "$TMP/ggml/src/ggml-vulkan/vulkan-shaders/types.glsl"
echo "=== k1 grid const absent? (expect 0) ==="
grep -c 'iq2xxs_grid_const' "$TMP/ggml/src/ggml-vulkan/vulkan-shaders/types.glsl"
echo "=== cleanup ==="
git -C "$LL" worktree remove --force "$TMP" >/dev/null 2>&1 && echo "worktree removed" || echo "worktree remove failed"
