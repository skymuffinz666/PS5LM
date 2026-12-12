#!/usr/bin/env bash
set -u
cd /home/skylar/PS5LM/third_party/llama.cpp || exit 1
echo "=== origin/master dequant_transpose registrations ==="
git show origin/master:ggml/src/ggml-vulkan/ggml-vulkan.cpp > /tmp/om-gv.cpp 2>/dev/null
grep -n 'pipeline_dequant_transpose\[' /tmp/om-gv.cpp
echo "=== our dequant_q8_0.comp full ==="
cat ggml/src/ggml-vulkan/vulkan-shaders/dequant_q8_0.comp
