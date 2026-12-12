#!/usr/bin/env bash
set -uo pipefail
cd /home/skylar/PS5LM/third_party/llama.cpp
echo "=== undo k2 partial apply ==="
git apply -R --reject /tmp/kernel/k2-hoist-dequant.patch 2>&1 | tail -5 || true
find . -name '*.rej' -delete
echo "rej after undo: $(find . -name '*.rej' | wc -l)"
echo "=== comp/funcs back to pre-k2? (mmvq_dot_product count) ==="
grep -c 'FLOAT_TYPE mmvq_dot_product' ggml/src/ggml-vulkan/vulkan-shaders/mul_mat_vecq_funcs.glsl
echo "=== apply k3 (FA split_k) with --reject ==="
git apply --reject /tmp/kernel/k3-fa-splitk.patch 2>&1 | head -25 || true
echo "--- k3 .rej files ---"
find . -name '*.rej'
