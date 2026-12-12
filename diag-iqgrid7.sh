#!/usr/bin/env bash
set -uo pipefail
LL=/home/skylar/PS5LM/third_party/llama.cpp
SH=$LL/ggml/src/ggml-vulkan/vulkan-shaders
echo "=== 1. 'int dot' banner source ==="
grep -n "int dot" "$LL/ggml/src/ggml-vulkan/ggml-vulkan.cpp"
echo
echo "=== 2. integer_dot_signed detection ==="
grep -n "integer_dot_signed\|integer_dot_unsigned\|shader_dot_product\|VK_EXT_SHADER_DOT_PRODUCT\|subgroup_ballot.*dot\|dot_product" "$LL/ggml/src/ggml-vulkan/ggml-vulkan.cpp" | head -15
echo
echo "=== 3. mul_mat_vecq.comp compute_outputs structure (lines 95-140) ==="
sed -n '95,140p' "$SH/mul_mat_vecq.comp"
echo
echo "=== 4. mul_mat_vec_base.glsl: NUM_ROWS/NUM_COLS + wg handling ==="
grep -n "NUM_ROWS\|NUM_COLS\|MUL_MAT_ID\|wg_size" "$SH/mul_mat_vec_base.glsl" | head -20
echo
echo "=== 5. what wg size does the runtime pick for mmq/matvec (DMMV_WG_SIZE etc) ==="
grep -n "DMMV_WG_SIZE\|wg_size_subgroup16\|GGML_VK_MMQ\|mmq_wg" "$LL/ggml/src/ggml-vulkan/ggml-vulkan.cpp" | head -15
