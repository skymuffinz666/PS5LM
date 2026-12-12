#!/bin/bash
cd ~/PS5LM/third_party/llama.cpp || exit 1
S=ggml/src/ggml-vulkan/vulkan-shaders
echo "=== expert_skip definition site ==="
grep -rn 'expert_skip' "$S"/mul_mat_vecq_funcs.glsl "$S"/mul_mat_vecq.comp 2>/dev/null | head
echo "=== how is expert_skip declared (uniform? const?) ==="
grep -rn 'expert_skip' "$S"/*.glsl "$S"/*.comp 2>/dev/null | grep -iE 'uniform|const|bool|define|=' | head
echo "=== topk_moe.comp: what did 0049 add? (diff stat + first hunks) ==="
git diff HEAD -- "$S"/topk_moe.comp | grep -E '^\+' | grep -vE '^\+\+\+' | head -20
echo "=== topk_moe line count change ==="
git diff --numstat HEAD -- "$S"/topk_moe.comp
echo "=== mul_mat_vecq_funcs.glsl: is it new? ==="
git log --oneline -1 -- "$S"/mul_mat_vecq_funcs.glsl 2>/dev/null; git diff HEAD --stat -- "$S"/mul_mat_vecq_funcs.glsl "$S"/mul_mat_vecq.comp
echo "=== who includes mul_mat_vecq_funcs.glsl ==="
grep -rln 'mul_mat_vecq_funcs' "$S"/*.comp | head
