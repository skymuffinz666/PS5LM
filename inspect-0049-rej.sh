#!/bin/bash
cd ~/PS5LM/third_party/llama.cpp || exit 1
P=../../stage-162/0049-moe-apr-shaders-and-fixes.patch
echo "=== 0049 llama-graph.cpp section ==="
awk '/^diff --git a\/src\/llama-graph.cpp/{f=1} f&&/^diff --git/&&!/llama-graph/{f=0} f' "$P" | head -60
echo "=== current llama-graph.cpp around 230 ==="
sed -n '210,260p' src/llama-graph.cpp
echo "=== verify 0049 shaders applied (q4_k): ==="
grep -n 'skipped\|expert_ok\|active\|exit' ggml/src/ggml-vulkan/vulkan-shaders/mul_mat_vec_q4_k.comp | head -8
echo "=== verify 0049 backend applied: ==="
grep -c 'shadow_logits' src/llama-moe-cache.cpp ggml/src/ggml-vulkan/ggml-vulkan.cpp 2>/dev/null
