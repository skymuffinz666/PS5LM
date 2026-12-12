#!/usr/bin/env bash
set -uo pipefail
cd /home/skylar/PS5LM/third_party/llama.cpp
echo "=== 0109 (k1) patch: the types.glsl hunk(s) ==="
awk '/^diff --git a\/ggml\/src\/ggml-vulkan\/vulkan-shaders\/types.glsl/{p=1} p&&/^diff --git/&&!/types.glsl/{if(seen)exit} {if(p)print} /^diff --git a\/ggml\/src\/ggml-vulkan\/vulkan-shaders\/types.glsl/{seen=1}' /home/skylar/PS5LM/patches/0109-*.patch 2>/dev/null | head -80
echo
echo "=== current types.glsl lines 595-665 (the IQ2_XXS shmem + init_iq_shmem region) ==="
sed -n '595,665p' ggml/src/ggml-vulkan/vulkan-shaders/types.glsl 2>/dev/null
echo
echo "=== git show HEAD types.glsl: same region (to see what 0109 changed vs k5) ==="
git show HEAD:ggml/src/ggml-vulkan/vulkan-shaders/types.glsl 2>/dev/null | grep -n 'iq2xxs_grid\|init_iq_shmem\|IQ2XXS_GRID_OFFSET\|NEEDS_INIT_IQ_SHMEM\|DATA_A_IQ2_XXS' | head -20