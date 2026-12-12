#!/usr/bin/env bash
set -uo pipefail
LL=/home/skylar/PS5LM/third_party/llama.cpp
SH=$LL/ggml/src/ggml-vulkan/vulkan-shaders
echo "=== a. mul_mat_vec_base.glsl includes ==="
grep -n "#include" "$SH/mul_mat_vec_base.glsl"
echo
echo "=== b. banner args at 6103-6112 ==="
sed -n '6103,6112p' "$LL/ggml/src/ggml-vulkan/ggml-vulkan.cpp"
echo
echo "=== c. integer_dot_signed assignment (line ~94 context) ==="
sed -n '85,100p' "$LL/ggml/src/ggml-vulkan/ggml-vulkan.cpp"
echo
echo "=== d. set layout: does matvec include IQ_GRID_BINDING? ==="
grep -n "IQ_GRID_BINDING\|NUM_DESCRIPTOR_BINDINGS" "$LL/ggml/src/ggml-vulkan/ggml-vulkan.cpp" | head -12
