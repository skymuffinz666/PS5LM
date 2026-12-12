#!/usr/bin/env bash
set -u
cd /home/skylar/PS5LM/third_party/llama.cpp || exit 1
echo "=== ggml_vk_create_pipeline signature ==="
grep -n 'void ggml_vk_create_pipeline\|ggml_vk_create_pipeline2' ggml/src/ggml-vulkan/ggml-vulkan.cpp | head -3
sed -n "$(grep -n 'static void ggml_vk_create_pipeline\|void ggml_vk_create_pipeline(' ggml/src/ggml-vulkan/ggml-vulkan.cpp | head -1 | cut -d: -f1),+12p" ggml/src/ggml-vulkan/ggml-vulkan.cpp
echo
echo "=== our dequant_q8_0.comp: DEQUANT_TRANSPOSE present? ==="
grep -n 'DEQUANT_TRANSPOSE\|binding = 2\|data_rows' ggml/src/ggml-vulkan/vulkan-shaders/dequant_q8_0.comp | head
echo
echo "=== our vulkan-shaders-gen.cpp: q8_0 transpose generator line ==="
grep -n 'dequant_.*_transpose\|tname == "q8_0"\|DEQUANT_TRANSPOSE' ggml/src/ggml-vulkan/vulkan-shaders/vulkan-shaders-gen.cpp | head
echo
echo "=== our ggml-vulkan.cpp line 3735 context (3730-3740) ==="
sed -n '3730,3740p' ggml/src/ggml-vulkan/ggml-vulkan.cpp
