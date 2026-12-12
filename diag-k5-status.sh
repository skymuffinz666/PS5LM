#!/usr/bin/env bash
set -uo pipefail
echo "=== build tree submodule git status (k5 edits present?) ==="
cd /home/skylar/PS5LM/third_party/llama.cpp 2>/dev/null && git status --short 2>/dev/null | head -20
echo
echo "=== IQ2XXS_DIRECT_GRID marker in tree? ==="
grep -rl 'IQ2XXS_DIRECT_GRID' /home/skylar/PS5LM/third_party/llama.cpp/ggml/src/ggml-vulkan/ 2>/dev/null | head
grep -rn 'IQ2XXS_DIRECT_GRID' /home/skylar/PS5LM/third_party/llama.cpp/ggml/src/ggml-vulkan/vulkan-shaders/*.cpp 2>/dev/null | head -3
echo
echo "=== current build eboot.bin ==="
ls -la /home/skylar/PS5LM/build/app-ps5/title/PPSA99575/eboot.bin 2>/dev/null
sha256sum /home/skylar/PS5LM/build/app-ps5/title/PPSA99575/eboot.bin 2>/dev/null
echo
echo "=== k5-snapshot contents ==="
ls -la /home/skylar/kernel/k5-snapshot/ 2>/dev/null
echo
echo "=== ~/kernel contents (k1/k4 snapshots + deltas) ==="
ls -la /home/skylar/kernel/ 2>/dev/null | head -40
