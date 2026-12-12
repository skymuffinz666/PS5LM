#!/usr/bin/env bash
cd /home/skylar/PS5LM
echo "=== which stack patches touch the kernel-commit files ==="
for f in types.glsl mul_mat_vecq_funcs.glsl mul_mat_vecq.comp flash_attn topk_moe soft_max sum_rows ggml-vulkan-types.h ggml-vulkan.cpp ggml-vulkan-push-constants.h mul_mat_vec_base.glsl; do
    hits=$(grep -l "$f" patches/*.patch patches/fleet/*.patch 2>/dev/null | xargs -n1 basename 2>/dev/null | tr '\n' ' ')
    echo "$f -> ${hits:-<none>}"
done
