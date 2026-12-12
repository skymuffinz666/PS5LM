#!/usr/bin/env bash
cd /home/skylar/PS5LM/third_party/llama.cpp
f=ggml/src/ggml-vulkan/vulkan-shaders/mul_mat_vecq_funcs.glsl
echo "=== master version: fallback + surrounding guards ==="
git show origin/master:"$f" | grep -n 'Non-hoisted\|mmvq_dot_product\|^#if\|^#elif\|^#else\|^#endif' | tail -40
echo
echo "=== master: lines around the fallback ==="
git show origin/master:"$f" | grep -n 'Non-hoisted' | head -1
