#!/usr/bin/env bash
set -uo pipefail
REPO=/home/skylar/PS5LM/third_party/llama.cpp
DELTA=/home/skylar/kernel/k5-0110-delta.patch
SH=ggml/src/ggml-vulkan/vulkan-shaders
cd "$REPO"

echo "=== current k5 marker present? (should be, before revert) ==="
grep -c 'IQ2XXS_DIRECT_GRID' "$SH/types.glsl" "$SH/mul_mat_vec_iq2_xxs.comp" 2>/dev/null

echo "=== reverse-apply k5 delta (restore k1 shader files) ==="
git apply --reverse "$DELTA" && echo "reverse-apply OK" || { echo "reverse-apply FAILED"; exit 1; }

echo "=== verify k1 markers restored ==="
grep -c 'IQ2XXS_DIRECT_GRID' "$SH/types.glsl" "$SH/mul_mat_vec_iq2_xxs.comp" 2>/dev/null
echo "  (expect 0 0 above)"
grep -n '^#else$' "$SH/types.glsl" 2>/dev/null | sed -n '1,3p'
echo "  types.glsl shmem-decl region now:"
sed -n '605,616p' "$SH/types.glsl" 2>/dev/null

echo "=== refresh stamp (fix-stamp.sh) ==="
bash /home/skylar/PS5LM/fix-stamp.sh

echo "=== diff stat vs HEAD (should match k1 state: types.glsl + .comp reverted) ==="
git diff --stat "$SH/types.glsl" "$SH/mul_mat_vec_iq2_xxs.comp" 2>/dev/null