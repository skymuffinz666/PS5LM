#!/usr/bin/env bash
set -uo pipefail
cd /home/skylar/PS5LM/third_party/llama.cpp
echo "=== submodule HEAD + diff stat vs base ==="
git rev-parse HEAD 2>/dev/null
git diff --stat 2>/dev/null | tail -25
echo
echo "=== files changed by k5 (vs k1): the two shader files ==="
git diff --stat ggml/src/ggml-vulkan/vulkan-shaders/types.glsl ggml/src/ggml-vulkan/vulkan-shaders/mul_mat_vec_iq2_xxs.comp 2>/dev/null
echo
echo "=== build result.json (last build metadata) ==="
find /home/skylar/PS5LM/build -name 'result.json' -newermt '2026-12-11' 2>/dev/null | head -3 | while read -r f; do echo "--- $f ---"; cat "$f" 2>/dev/null | head -40; done
echo
echo "=== all eboot artifacts (bin + elf) with sha ==="
for f in /home/skylar/PS5LM/build/app-ps5/eboot.elf /home/skylar/PS5LM/build/app-ps5/title/PPSA99575/eboot.bin; do
  if [ -f "$f" ]; then ls -la "$f"; sha256sum "$f"; fi
done
echo
echo "=== search for any eboot with sha b7af5307 or f308a502 ==="
find /home/skylar -name 'eboot*.bin' -o -name 'eboot*.elf' 2>/dev/null | head -20 | while read -r f; do
  s=$(sha256sum "$f" 2>/dev/null | cut -c1-8); sz=$(stat -c%s "$f" 2>/dev/null)
  echo "$s $sz $f"
done
