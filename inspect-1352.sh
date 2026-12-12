#!/usr/bin/env bash
set -u
cd /home/skylar/PS5LM/third_party/llama.cpp || exit 1
echo "=== 1352b6e50 diff ==="
git show 1352b6e50 --format='%s%n%b' | head -120
echo
echo "=== our topk_moe.comp: total lines ==="
wc -l ggml/src/ggml-vulkan/vulkan-shaders/topk_moe.comp
echo "=== our topk_moe.comp around the conflict (100-135) ==="
sed -n '100,135p' ggml/src/ggml-vulkan/vulkan-shaders/topk_moe.comp
echo
echo "=== is topk_moe gated/used? ggml-vulkan.cpp refs ==="
grep -n 'topk_moe\|TOPK_MOE' ggml/src/ggml-vulkan/ggml-vulkan.cpp | head -20
