#!/usr/bin/env bash
set -u
cd /home/skylar/PS5LM/third_party/llama.cpp || exit 1
f=ggml/src/ggml-vulkan/vulkan-shaders/types.glsl
echo "=== array + reverted fn present? ==="
grep -n 'iq2xxs_grid_const\|iq_grid\[IQ2XXS_GRID_OFFSET' "$f"
echo "=== entry count (should be 256) ==="
awk '/const uvec2\[256\] iq2xxs_grid_const = \{/,/^};/' "$f" | grep -o 'uvec2(' | wc -l
echo "=== context around reverted init_iq_shmem ==="
ln=$(grep -n 'iq2xxs_grid_const\[i + gl_LocalInvocationIndex.x\]' "$f" | head -1 | cut -d: -f1)
sed -n "$((ln-4)),$((ln+3))p" "$f"
