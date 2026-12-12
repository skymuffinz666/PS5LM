#!/bin/bash
cd ~/PS5LM/third_party/llama.cpp || exit 1
V=ggml/src/ggml-vulkan/ggml-vulkan.cpp
echo "=== who references almost_ready_fence / event_fence? ==="
grep -n 'almost_ready_fence\|event_fence' "$V" | head -30
echo "=== readback impl in vulkan (graph_register_readback) ==="
grep -n 'register_readback\|clear_readbacks\|readback' "$V" | head -15
echo "=== does readback use a fence? ==="
grep -n 'readback' "$V" | grep -iE 'fence|wait|sync' | head
echo "=== old wait_for_fence in HEAD (pre-0049)? ==="
git show HEAD:ggml/src/ggml-vulkan/ggml-vulkan.cpp 2>/dev/null | grep -n 'ggml_vk_wait_for_fence\|almost_ready_fence\|event_fence' | head
echo "=== 0049 event_record region (+26) ==="
awk '/^diff --git a\/ggml\/src\/ggml-vulkan\/ggml-vulkan.cpp/{f=1;next} f&&/^diff --git/{f=0} f' ../../stage-162/0049-moe-apr-shaders-and-fixes.patch | sed -n '/ggml_backend_vk_event_record/,/^@@/p' | grep -E '^\+' | head -20
