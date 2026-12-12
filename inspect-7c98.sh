#!/usr/bin/env bash
set -u
cd /home/skylar/PS5LM/third_party/llama.cpp || exit 1
echo "=== 7c989a9cd files ==="
git show 7c989a9cd --stat --format='' | head -20
echo
echo "=== 7c989a9cd ggml-vulkan.cpp diff ==="
git show 7c989a9cd -- ggml/src/ggml-vulkan/ggml-vulkan.cpp | head -120
echo
echo "=== our tree: dequant_transpose / dequant_kv / use_dequant refs ==="
grep -n 'dequant_transpose\|dequant_q8_0\|dequant_q4_0\|use_dequant_kv\|pipeline_dequant' ggml/src/ggml-vulkan/ggml-vulkan.cpp | head -30
echo
echo "=== our ggml-vulkan.cpp around 3798 (conflict region) ==="
sed -n '3780,3820p' ggml/src/ggml-vulkan/ggml-vulkan.cpp
