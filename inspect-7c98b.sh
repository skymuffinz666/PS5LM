#!/usr/bin/env bash
set -u
cd /home/skylar/PS5LM/third_party/llama.cpp || exit 1
echo "=== 7c989a9cd dequant_q4_0.comp diff ==="
git show 7c989a9cd -- ggml/src/ggml-vulkan/vulkan-shaders/dequant_q4_0.comp
echo
echo "=== 7c989a9cd vulkan-shaders-gen.cpp diff ==="
git show 7c989a9cd -- ggml/src/ggml-vulkan/vulkan-shaders/vulkan-shaders-gen.cpp
echo
echo "=== our tree: dequant_q8_0_transpose registration anchor ==="
grep -n 'dequant_q8_0_transpose\|pipeline_dequant_transpose' ggml/src/ggml-vulkan/ggml-vulkan.cpp | head
echo
echo "=== our tree: does dequant_q4_0.comp exist? q8_0 transpose comp? ==="
ls -la ggml/src/ggml-vulkan/vulkan-shaders/dequant_q4_0.comp ggml/src/ggml-vulkan/vulkan-shaders/dequant_q8_0_transpose.comp 2>&1
echo "--- our dequant_q4_0.comp head ---"
head -20 ggml/src/ggml-vulkan/vulkan-shaders/dequant_q4_0.comp 2>&1
