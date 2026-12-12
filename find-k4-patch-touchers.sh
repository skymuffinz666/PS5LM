#!/usr/bin/env bash
set -uo pipefail
cd /home/skylar/PS5LM
echo "=== which patches touch dequant_q4_0.comp ==="
for f in patches/*.patch patches/fleet/*.patch; do
  if grep -lq 'dequant_q4_0\.comp' "$f" 2>/dev/null; then echo "$f"; fi
done
echo "=== which patches touch vulkan-shaders-gen.cpp ==="
for f in patches/*.patch patches/fleet/*.patch; do
  if grep -lq 'vulkan-shaders-gen\.cpp' "$f" 2>/dev/null; then echo "$f"; fi
done
echo "=== which patches touch ggml-vulkan.cpp ==="
for f in patches/*.patch patches/fleet/*.patch; do
  if grep -lq 'ggml-vulkan\.cpp' "$f" 2>/dev/null; then echo "$f"; fi
done
