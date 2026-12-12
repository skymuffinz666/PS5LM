#!/bin/bash
cd ~/PS5LM/third_party/llama.cpp || exit 1
V=ggml/src/ggml-vulkan
echo "=== how is topk_moe WIDE selected? (dispatch site) ==="
grep -n 'topk_moe\|WIDE' "$V"/ggml-vulkan.cpp | grep -iE 'wide|topk_moe' | head -20
echo "=== is WIDE a compile define or runtime? ==="
grep -rn 'define WIDE\|WIDE\b' "$V"/vulkan-shaders/topk_moe.comp | head
echo "=== topk_moe shader compile variants (gen) ==="
grep -n 'topk_moe' "$V"/vulkan-shaders/vulkan-shaders-gen.cpp | head
echo "=== where topk_moe op is dispatched (ggml-vulkan) ==="
grep -n 'GGML_OP_TOPK_MOE\|topk_moe' "$V"/ggml-vulkan.cpp | head
echo "=== 0049: what condition gates WIDE in the backend? ==="
grep -n 'WIDE\|wide' ../../stage-162/0049-moe-apr-shaders-and-fixes.patch | head
