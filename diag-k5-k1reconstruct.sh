#!/usr/bin/env bash
set -uo pipefail
cd /home/skylar/PS5LM/third_party/llama.cpp
P=/home/skylar/PS5LM/patches/0109-vulkan-iq-gridtables-storage-buffer.patch
echo "=== 0109 types.glsl: ALL added (+) lines mentioning the key symbols ==="
awk '/^diff --git a\/ggml\/src\/ggml-vulkan\/vulkan-shaders\/types.glsl/{p=1;next} /^diff --git/{p=0} p' "$P" 2>/dev/null \
  | grep -n '^+' \
  | grep -i 'iq2xxs_grid\|init_iq_shmem\|#elif\|#ifndef\|#else\|#endif\|NEEDS_INIT\|DATA_A_IQ2_XXS\|shared uvec2' | head -40
echo
echo "=== 0109 types.glsl: the #if/#elif/#endif structure it created (context+added, IQ2 region) ==="
awk '/^diff --git a\/ggml\/src\/ggml-vulkan\/vulkan-shaders\/types.glsl/{p=1;next} /^diff --git/{p=0} p' "$P" 2>/dev/null \
  | grep -n 'IQ2_XXS\|iq2xxs_grid\[256\]\|iq2xs_grid\[512\]\|iq2s_grid\[1024\]\|#elif defined(DATA_A_IQ2\|#if defined(DATA_A_IQ2_XXS)\|#ifndef IQ2XXS\|NEEDS_INIT_IQ_SHMEM' | head -30
echo
echo "=== CURRENT types.glsl: exact lines 604-660 with line numbers (k5 version) ==="
grep -n '' ggml/src/ggml-vulkan/vulkan-shaders/types.glsl 2>/dev/null | sed -n '604,660p'
echo
echo "=== Does any patch OUTSIDE patches/ dir touch types.glsl? (stamp lists 57) ==="
head -1 /home/skylar/PS5LM/third_party/llama.cpp/.git/ps5lm-patches 2>/dev/null
echo "stamp patch hashes: $(tail -n +2 /home/skylar/PS5LM/third_party/llama.cpp/.git/ps5lm-patches 2>/dev/null | wc -l)"
ls /home/skylar/PS5LM/patches/fleet/*.patch 2>/dev/null | wc -l
grep -rl 'vulkan-shaders/types.glsl' /home/skylar/PS5LM/patches/ 2>/dev/null