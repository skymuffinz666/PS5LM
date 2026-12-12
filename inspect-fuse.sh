#!/usr/bin/env bash
set -u
cd /home/skylar/PS5LM/third_party/llama.cpp || exit 1
echo "############ afb813765 (qwen4exp SIGMOID->SCALE->hc_post fuse) ############"
git show afb813765 --format='%s%n%b' | head -140
echo
echo "############ 7c989a9cd (Q4_0 KV dequant+transpose FA) — stat + head ############"
git show 7c989a9cd --stat --format='%s%n%b' | head -40
echo
echo "############ our tree: qwen4exp hc_post / SIGMOID fusion refs ############"
grep -rn 'hc_post\|HC_POST\|SIGMOID' ggml/src/ggml-vulkan/ggml-vulkan-types.h | head
echo "--- ggml-vulkan.cpp qwen4exp fusion refs ---"
grep -n 'qwen4exp\|hc_post' ggml/src/ggml-vulkan/ggml-vulkan.cpp | head
