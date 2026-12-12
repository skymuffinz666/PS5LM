#!/usr/bin/env bash
set -u
cd /home/skylar/PS5LM/third_party/llama.cpp || exit 1
f=ggml/src/ggml-vulkan/vulkan-shaders/types.glsl
echo "array present (expect 0): $(grep -c 'iq2xxs_grid_const' "$f")"
echo "storage read present (expect 1): $(grep -c 'iq_grid\[IQ2XXS_GRID_OFFSET' "$f")"
echo "lines (expect 1087): $(wc -l < "$f")"
