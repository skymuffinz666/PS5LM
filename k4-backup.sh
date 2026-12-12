#!/usr/bin/env bash
set -euo pipefail
cd /home/skylar/PS5LM/third_party/llama.cpp || exit 1
BK=/tmp/k4-backup
mkdir -p "$BK"
cp ggml/src/ggml-vulkan/ggml-vulkan.cpp "$BK/ggml-vulkan.cpp"
cp ggml/src/ggml-vulkan/vulkan-shaders/vulkan-shaders-gen.cpp "$BK/vulkan-shaders-gen.cpp"
cp ggml/src/ggml-vulkan/vulkan-shaders/dequant_q4_0.comp "$BK/dequant_q4_0.comp"
echo "backed up to $BK:"
ls -la "$BK"
echo "=== sha of backups ==="
sha256sum "$BK"/* | awk '{print $1, $2}'
