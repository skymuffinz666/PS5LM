#!/usr/bin/env bash
set -euo pipefail
LL=/home/skylar/PS5LM/third_party/llama.cpp/ggml/src/ggml-vulkan/vulkan-shaders
mkdir -p "$HOME/kernel/k5-snapshot"
cp "$LL/mul_mat_vec_iq2_xxs.comp" "$LL/types.glsl" "$HOME/kernel/k5-snapshot/"
echo "snapshot: $(ls -la "$HOME/kernel/k5-snapshot/")"
