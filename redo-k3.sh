#!/usr/bin/env bash
set -uo pipefail
cd /home/skylar/PS5LM/third_party/llama.cpp
mkdir -p /home/skylar/kernel
git format-patch -1 04586184c --stdout > /home/skylar/kernel/k1-iq2-gridtables.patch
git format-patch -1 ae81d7f09 --stdout > /home/skylar/kernel/k2-hoist-dequant.patch
git format-patch -1 b11253a1d --stdout > /home/skylar/kernel/k3-fa-splitk.patch
wc -l /home/skylar/kernel/*.patch
echo "=== undo k2 partial apply ==="
git apply -R --reject /home/skylar/kernel/k2-hoist-dequant.patch 2>&1 | tail -4 || true
find . -name '*.rej' -delete
echo "mmvq_dot_product count after undo (want 4 = base+0033, k2 gone):"
grep -c 'FLOAT_TYPE mmvq_dot_product' ggml/src/ggml-vulkan/vulkan-shaders/mul_mat_vecq_funcs.glsl
echo "=== apply k3 (FA split_k) with --reject ==="
git apply --reject /home/skylar/kernel/k3-fa-splitk.patch 2>&1 | head -25 || true
echo "--- k3 .rej files ---"
find . -name '*.rej'
