#!/usr/bin/env bash
cd /home/skylar/PS5LM/third_party/llama.cpp/ggml/src/ggml-vulkan/vulkan-shaders
f=mul_mat_vecq_funcs.glsl
echo "=== return sum; occurrences ==="
grep -n 'return sum;' "$f"
echo "=== IQ1M_DELTA / iq1s_grid_gpu region ==="
grep -n 'IQ1M_DELTA\|iq1s_grid_gpu\|DATA_A_IQ1_S' "$f"
echo "=== all mmvq_dot_product defs ==="
grep -n 'FLOAT_TYPE mmvq_dot_product' "$f"
echo "=== lines 640-720 ==="
sed -n '640,720p' "$f"
