#!/usr/bin/env bash
set -u
cd /home/skylar/PS5LM/third_party/llama.cpp || exit 1
sed -n '600,650p' ggml/src/ggml-vulkan/vulkan-shaders/types.glsl | cat -n
