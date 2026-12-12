#!/usr/bin/env bash
cd /home/skylar/PS5LM/third_party/llama.cpp
f=ggml/src/ggml-vulkan/vulkan-shaders/mul_mat_vecq_funcs.glsl
echo "=== d2bceda3d (base) mmvq_dot_product defs ==="
git show d2bceda3d:"$f" | grep -n 'FLOAT_TYPE mmvq_dot_product\|DATA_A_IQ2_XXS)\|Non-hoisted' | head
echo "=== base total lines ==="
git show d2bceda3d:"$f" | wc -l
echo "=== does 0033 touch this file? ==="
grep -c 'mul_mat_vecq_funcs' /home/skylar/PS5LM/patches/0033-vulkan-iq2-iq3-q8-1-shaders.patch
echo "=== current tree: mmvq_dot_product guards (type-specific) ==="
grep -n 'FLOAT_TYPE mmvq_dot_product' "$f"
