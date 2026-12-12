#!/usr/bin/env bash
set -uo pipefail
LL=/home/skylar/PS5LM/third_party/llama.cpp
SH=$LL/ggml/src/ggml-vulkan/vulkan-shaders
echo "=== 1. OLD base (d2bceda3d) IQ2_XXS: const decl + init_iq_shmem ==="
git -C "$LL" show d2bceda3d:ggml/src/ggml-vulkan/vulkan-shaders/types.glsl > /tmp/types-base.glsl
grep -n "iq2xxs_grid" /tmp/types-base.glsl | head
echo "--- old init_iq_shmem variants (all) ---"
grep -n -B2 -A14 "void init_iq_shmem" /tmp/types-base.glsl | head -100
echo
echo "=== 2. who READS iq2xxs_grid (current tree) ==="
grep -rn "iq2xxs_grid" "$SH" --include=*.comp --include=*.glsl | grep -v "types.glsl" | head -20
echo "--- in types.glsl (dequant fns) ---"
grep -n "iq2xxs_grid" "$SH/types.glsl"
echo
echo "=== 3. mul_mat_vec_iq2_xxs.comp (full) ==="
cat -n "$SH/mul_mat_vec_iq2_xxs.comp"
echo
echo "=== 4. ggml-vulkan.cpp: IQ2_XXS matvec dispatch ==="
grep -n "iq2_xxs\|IQ2_XXS" "$LL/ggml/src/ggml-vulkan/ggml-vulkan.cpp" | head -30
