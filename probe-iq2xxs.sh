#!/usr/bin/env bash
set -u
cd /home/skylar/PS5LM/third_party/llama.cpp || exit 1
f=ggml/src/ggml-vulkan/vulkan-shaders/types.glsl
echo "lines=$(wc -l < "$f")"
echo "=== IQ2_XXS / grid anchors ==="
grep -n 'DATA_A_IQ2_XXS\|iq2xxs_grid\|IQ2XXS_GRID_OFFSET\|init_iq_shmem\|IQGrid\|IQ_GRID_BINDING\|NEEDS_INIT_IQ_SHMEM' "$f" | head -60
echo "=== ggml-vulkan.cpp grid offsets ==="
grep -n 'IQ2XXS_GRID_OFFSET\|IQ1S_GRID_OFFSET\|IQ_GRID_BINDING\|iq_grid_buf\|vk_iq_grids' ggml/src/ggml-vulkan/ggml-vulkan.cpp ggml/src/ggml-vulkan/ggml-vulkan-types.h | head -40
