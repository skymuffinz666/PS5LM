#!/bin/bash
cd ~/PS5LM/third_party/llama.cpp || exit 1
V=ggml/src/ggml-vulkan/ggml-vulkan.cpp
echo "=== HEAD (pre-0049) event_record ==="
git show HEAD:"$V" 2>/dev/null | sed -n '/ggml_backend_vk_event_record/,/^}/p' | head -40
echo "=== current event_record ==="
sed -n '/ggml_backend_vk_event_record/,/^}/p' "$V" | head -45
echo "=== in_memcpys / memsets: where filled? ==="
grep -n 'in_memcpys\|->memsets\|\.memsets' "$V" | head
