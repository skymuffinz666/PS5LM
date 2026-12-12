#!/usr/bin/env bash
set -uo pipefail
cd /home/skylar/PS5LM/third_party/llama.cpp
echo "=== undo k3 partial apply ==="
git apply -R --reject /home/skylar/kernel/k3-fa-splitk.patch 2>&1 | tail -6 || true
find . -name '*.rej' -delete
echo "gqa_group count (want 0): $(grep -c 'gqa_group' ggml/src/ggml-vulkan/ggml-vulkan.cpp)"
echo "=== confirm k1 still present (iq2xxs_grid_gpu storage buffer) ==="
grep -c 'iq2xxs_grid_gpu\|grid_gpu' ggml/src/ggml-vulkan/ggml-vulkan.cpp ggml/src/ggml-vulkan/vulkan-shaders/types.glsl 2>/dev/null
echo "=== conflict markers ==="
grep -rl '^<<<<<<<\|^>>>>>>>' ggml src tools common tests 2>/dev/null | head
