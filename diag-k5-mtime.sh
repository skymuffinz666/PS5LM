#!/usr/bin/env bash
set -uo pipefail
B=/home/skylar/PS5LM/build/app-ps5/llama
SH=/home/skylar/PS5LM/third_party/llama.cpp/ggml/src/ggml-vulkan/vulkan-shaders
echo "=== generated shader cpp locations + mtimes ==="
find "$B" -name "mul_mat_vec_iq2_xxs.comp.cpp" -o -name "types.glsl" -path "*build*" 2>/dev/null | head -5
GEN=$(find "$B" -name "mul_mat_vec_iq2_xxs.comp.cpp" 2>/dev/null | head -1)
echo "gen file: $GEN"
if [ -n "$GEN" ]; then
  stat -c '%y %n' "$GEN" "$SH/mul_mat_vec_iq2_xxs.comp" "$SH/types.glsl" 2>/dev/null
  echo "--- arr len fields in gen file (first variant lens) ---"
  grep -oE "arr_[a-z0-9_]+_len\[[0-9]+\] = [0-9]+" "$GEN" 2>/dev/null | head -3
  grep -cE "^\s*[0-9]+," "$GEN" 2>/dev/null | head -1
fi
echo
echo "=== eboot outputs ==="
ls -la /home/skylar/PS5LM/build/app-ps5/eboot.elf /home/skylar/PS5LM/build/app-ps5/title/PPSA99575/eboot.bin 2>/dev/null
sha256sum /home/skylar/PS5LM/build/app-ps5/title/PPSA99575/eboot.bin 2>/dev/null
