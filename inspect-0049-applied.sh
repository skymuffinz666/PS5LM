#!/bin/bash
cd ~/PS5LM/third_party/llama.cpp || exit 1
echo "=== shader diffs applied? (stat) ==="
git diff --stat -- ggml/src/ggml-vulkan/vulkan-shaders/ | tail -5
echo "=== q4_k shader diff head ==="
git diff -- ggml/src/ggml-vulkan/vulkan-shaders/mul_mat_vec_q4_k.comp | head -40
echo "=== read_streamed_rows_cached still in tree? ==="
grep -rn 'read_streamed_rows_cached' src/ include/ | head -5
echo "=== read_ranges signature ==="
grep -rn 'read_ranges' src/llama-model.h src/llama-model.cpp | head -5
echo "=== 0049 ggml-vulkan.cpp diff stat ==="
git diff --stat -- ggml/src/ggml-vulkan/ggml-vulkan.cpp ggml/src/ggml-backend.cpp | tail -4
