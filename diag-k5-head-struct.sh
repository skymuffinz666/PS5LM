#!/usr/bin/env bash
set -uo pipefail
cd /home/skylar/PS5LM/third_party/llama.cpp
P=/home/skylar/PS5LM/patches/0109-vulkan-iq-gridtables-storage-buffer.patch
echo "=== HEAD (pre-k1) types.glsl lines 983-1015 (IQ2 shmem decl + init region) ==="
git show HEAD:ggml/src/ggml-vulkan/vulkan-shaders/types.glsl 2>/dev/null | sed -n '983,1015p' | grep -n ''
echo
echo "=== 0109 types.glsl hunk: UNFILTERED, the region around iq2xxs_grid[256] decl (first 60 lines of hunk) ==="
awk '/^diff --git a\/ggml\/src\/ggml-vulkan\/vulkan-shaders\/types.glsl/{p=1} /^diff --git/&&!/types\.glsl/{if(p)exit} {if(p)print}' "$P" 2>/dev/null | grep -n 'iq2xxs_grid\[256\]\|iq2xs_grid\[512\]\|iq2s_grid\[1024\]\|#elif\|#if defined(DATA_A_IQ2\|#else\|#endif\|layout (binding' | head -30
echo
echo "=== Specifically: does 0109 modify the '#elif' line preceding iq2xxs_grid[256]? Show 12 lines of context around 'iq2xxs_grid[256]' in the patch ==="
awk '/^diff --git a\/ggml\/src\/ggml-vulkan\/vulkan-shaders\/types.glsl/{p=1} /^diff --git/&&!/types\.glsl/{if(p)exit} {if(p)print}' "$P" 2>/dev/null | grep -n -B8 -A2 'iq2xxs_grid\[256\]' | head -40