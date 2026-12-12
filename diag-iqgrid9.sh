#!/usr/bin/env bash
set -uo pipefail
SH=/home/skylar/PS5LM/third_party/llama.cpp/ggml/src/ggml-vulkan/vulkan-shaders
LL=/home/skylar/PS5LM/third_party/llama.cpp/ggml/src/ggml-vulkan
echo "=== mul_mat_vec_iface.glsl includes ==="
grep -n "#include" "$SH/mul_mat_vec_iface.glsl" | head
echo
echo "=== NUM_DESCRIPTOR_BINDINGS / IQ_GRID_BINDING definitions ==="
grep -rn "NUM_DESCRIPTOR_BINDINGS" "$LL/ggml-vulkan.cpp" "$LL/ggml-vulkan-types.h" 2>/dev/null | grep -i "define\|constexpr\|const " | head -5
grep -rn "IQ_GRID_BINDING" "$LL/ggml-vulkan.cpp" "$LL/ggml-vulkan-types.h" 2>/dev/null | grep -i "define\|constexpr\|const " | head -5
echo
echo "=== set layout creation around 5764 ==="
sed -n '5750,5790p' "$LL/ggml-vulkan.cpp"
