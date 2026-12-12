#!/usr/bin/env bash
set -uo pipefail
LL=/home/skylar/PS5LM/third_party/llama.cpp
SH=$LL/ggml/src/ggml-vulkan/vulkan-shaders
echo "=== 1. which .comp generates mul_mat_vec_id / dmmv_id arrays ==="
grep -n "mul_mat_vec_id\|dmmv_id" "$SH/vulkan-shaders-gen.cpp" | head -8
echo
echo "=== 2. gen: how mul_mat_vec_iq2_xxs variants are compiled (around the iq loop) ==="
grep -n "mul_mat_vec_\" + tname\|MUL_MAT_ID\|mul_mat_vec_iq2_xxs" "$SH/vulkan-shaders-gen.cpp" | head -20
echo
echo "=== 3. ggml-vulkan.cpp dispatch: when q8_1 mmvq vs f16 matvec vs matvec_id ==="
grep -n "pipeline_dequant_mul_mat_vec_q8_1\|mul_mat_vec_q8_1\|use_q8_1\|q8_1_f32" "$LL/ggml/src/ggml-vulkan/ggml-vulkan.cpp" | head -20
echo
echo "=== 4. context of the IQ2_XXS special-case sites (7767, 9149) ==="
sed -n '7755,7790p' "$LL/ggml/src/ggml-vulkan/ggml-vulkan.cpp"
echo "..."
sed -n '9140,9165p' "$LL/ggml/src/ggml-vulkan/ggml-vulkan.cpp"
echo
echo "=== 5. is mul_mat_vecq ours (stack) or upstream? ==="
grep -ln "mul_mat_vecq\|mmvq\|cache_b_qs" /home/skylar/PS5LM/patches/*.patch /home/skylar/PS5LM/patches/fleet/*.patch 2>/dev/null
echo "--- git log for mul_mat_vecq.comp ---"
git -C "$LL" log --oneline -3 -- ggml/src/ggml-vulkan/vulkan-shaders/mul_mat_vecq.comp 2>/dev/null
echo
echo "=== 6. moe-stream: how experts are matmul'd (grep moe_stream dispatch) ==="
grep -n "moe_stream\|MOE_STREAM" "$LL/ggml/src/ggml-vulkan/ggml-vulkan.cpp" | head -10
