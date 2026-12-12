#!/usr/bin/env bash
set -u
cd /home/skylar/PS5LM/third_party/llama.cpp || exit 1
echo "=== our FA dequant_transpose dispatch region (9740-9820) ==="
sed -n '9740,9820p' ggml/src/ggml-vulkan/ggml-vulkan.cpp
echo
echo "=== how many descriptors does the FA path bind for tr_k/tr_v? grep bind calls near ==="
grep -n 'tr_k\|tr_v\|dequant_transpose\|data_rows\|stride_b' ggml/src/ggml-vulkan/ggml-vulkan.cpp | sed -n '1,40p'
