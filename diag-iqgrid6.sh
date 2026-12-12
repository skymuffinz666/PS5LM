#!/usr/bin/env bash
set -uo pipefail
LL=/home/skylar/PS5LM/third_party/llama.cpp
SH=$LL/ggml/src/ggml-vulkan/vulkan-shaders
echo "=== 1. dispatch function containing the AMD IQ2_XXS k>=512 rule ==="
awk 'NR>=7600 && NR<=7772' "$LL/ggml/src/ggml-vulkan/ggml-vulkan.cpp" | grep -nE "^(static )?(bool|void|int|int64_t)" | tail -3
sed -n '7735,7772p' "$LL/ggml/src/ggml-vulkan/ggml-vulkan.cpp"
echo
echo "=== 2. callers of that function ==="
FN=$(awk 'NR<=7767 && /^(static )?(bool|void|int) ggml_vk_[a-z_0-9]+\(/ {name=$0} END{print name}' "$LL/ggml/src/ggml-vulkan/ggml-vulkan.cpp" | grep -oE "ggml_vk_[a-z_0-9]+" | head -1)
echo "function: $FN"
grep -n "$FN" "$LL/ggml/src/ggml-vulkan/ggml-vulkan.cpp" | head
echo
echo "=== 3. mul_mat_vecq.comp: head + main structure ==="
sed -n '1,60p' "$SH/mul_mat_vecq.comp"
echo "--- around init_iq_shmem (130-160) ---"
sed -n '130,160p' "$SH/mul_mat_vecq.comp"
