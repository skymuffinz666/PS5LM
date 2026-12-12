#!/usr/bin/env bash
set -uo pipefail
cd /home/skylar/PS5LM/third_party/llama.cpp
echo "=== which patches (0102-0109 + any) touch the 2 k5 files? ==="
grep -l 'mul_mat_vec_iq2_xxs.comp' /home/skylar/PS5LM/patches/*.patch 2>/dev/null
echo "--- types.glsl touched by: ---"
grep -l 'vulkan-shaders/types.glsl' /home/skylar/PS5LM/patches/*.patch 2>/dev/null
echo
echo "=== full git diff HEAD of mul_mat_vec_iq2_xxs.comp (should be pure k5 if no patch touched it) ==="
git diff HEAD -- ggml/src/ggml-vulkan/vulkan-shaders/mul_mat_vec_iq2_xxs.comp 2>/dev/null
echo
echo "=== IQ2XXS_DIRECT_GRID occurrences + context in types.glsl ==="
grep -n 'IQ2XXS_DIRECT_GRID' ggml/src/ggml-vulkan/vulkan-shaders/types.glsl 2>/dev/null
echo "--- context around each (types.glsl) ---"
grep -n -B3 -A8 'IQ2XXS_DIRECT_GRID' ggml/src/ggml-vulkan/vulkan-shaders/types.glsl 2>/dev/null | head -60
echo
echo "=== IQ2XXS_DIRECT_GRID occurrences + context in mul_mat_vec_iq2_xxs.comp ==="
grep -n -B2 -A6 'IQ2XXS_DIRECT_GRID' ggml/src/ggml-vulkan/vulkan-shaders/mul_mat_vec_iq2_xxs.comp 2>/dev/null | head -50
echo
echo "=== is there a -DIQ2XXS_DIRECT_GRID build define anywhere? (how is it enabled) ==="
grep -rn 'IQ2XXS_DIRECT_GRID' ggml/src/ggml-vulkan/ --include=*.cpp --include=*.h --include=CMakeLists.txt --include=*.cmake 2>/dev/null | head
grep -rn 'IQ2XXS_DIRECT_GRID' /home/skylar/PS5LM/third_party/llama.cpp/ggml/src/ggml-vulkan/vulkan-shaders/gen/ 2>/dev/null | head