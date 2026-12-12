#!/usr/bin/env bash
set -uo pipefail
LL=/home/skylar/PS5LM/third_party/llama.cpp
SH=$LL/ggml/src/ggml-vulkan/vulkan-shaders
echo "=== backup dir ==="
ls -la /tmp/k4-backup/ 2>/dev/null || echo "MISSING /tmp/k4-backup"
echo "=== current file mtimes ==="
ls -la "$LL/ggml/src/ggml-vulkan/ggml-vulkan.cpp" "$SH/vulkan-shaders-gen.cpp" "$SH/dequant_q4_0.comp"
echo "=== diff sizes (backup vs current) ==="
for pair in "ggml-vulkan.cpp:$LL/ggml/src/ggml-vulkan/ggml-vulkan.cpp" "vulkan-shaders-gen.cpp:$SH/vulkan-shaders-gen.cpp" "dequant_q4_0.comp:$SH/dequant_q4_0.comp"; do
  b="/tmp/k4-backup/${pair%%:*}"
  c="${pair#*:}"
  if [ -f "$b" ]; then
    n=$(diff -u "$b" "$c" | wc -l)
    echo "${pair%%:*}: backup exists, diff lines = $n"
  else
    echo "${pair%%:*}: NO BACKUP at $b"
  fi
done
