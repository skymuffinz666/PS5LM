#!/bin/bash
cd ~/PS5LM/third_party/llama.cpp || exit 1
S=ggml/src/ggml-vulkan/vulkan-shaders
echo "=== shaders with expert_skip block ==="
grep -l 'expert_skip' "$S"/mul_mat_vec_*.comp | wc -l
grep -l 'expert_skip' "$S"/mul_mat_vec_*.comp | xargs -n1 basename
echo "=== full early-exit block in q4_k (context) ==="
grep -n 'expert_skip\|MUL_MAT_ID\|compute_outputs\|get_offsets' "$S"/mul_mat_vec_q4_k.comp | head
echo "=== is expert_skip a uniform/param? where defined ==="
grep -rn 'expert_skip' "$S"/mul_mat_vec_q4_k.comp
echo "=== other 0049 shader changes beyond early-exit? (q4_k full diff) ==="
git diff HEAD -- "$S"/mul_mat_vec_q4_k.comp | grep -E '^\+' | grep -vE 'expert_skip|D_TYPE\(0\)|batch_stride_d|unroll|for \(|return;|#endif|#ifdef|data_d|gl_Local' | head
echo "=== does ggml-vulkan.cpp define expert_skip / pass it? ==="
grep -n 'expert_skip' ggml/src/ggml-vulkan/ggml-vulkan.cpp | head
