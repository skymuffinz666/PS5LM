#!/usr/bin/env bash
set -uo pipefail
echo "=== grep logs for k5 hashes (b7af5307 / 30b0804b / f308a502) ==="
grep -rl 'b7af5307\|30b0804b\|f308a502' /home/skylar/PS5LM/*.log /home/skylar/PS5LM/build/*.log /home/skylar/*.log /home/skylar/kernel/ 2>/dev/null | head
grep -rn 'b7af5307' /home/skylar/PS5LM/*.log /home/skylar/*.log 2>/dev/null | head -5
echo
echo "=== k5-snapshot vs current tree (identical?) ==="
for f in mul_mat_vec_iq2_xxs.comp types.glsl; do
  a=/home/skylar/kernel/k5-snapshot/$f
  case $f in
    mul_mat_vec_iq2_xxs.comp) b=/home/skylar/PS5LM/third_party/llama.cpp/ggml/src/ggml-vulkan/vulkan-shaders/mul_mat_vec_iq2_xxs.comp ;;
    types.glsl) b=/home/skylar/PS5LM/third_party/llama.cpp/ggml/src/ggml-vulkan/vulkan-shaders/types.glsl ;;
  esac
  if cmp -s "$a" "$b"; then echo "IDENTICAL: $f"; else echo "DIFFER: $f"; diff "$a" "$b" | head -20; fi
done
echo
echo "=== full vulkan-dir modified file list in submodule ==="
cd /home/skylar/PS5LM/third_party/llama.cpp
git status --short ggml/src/ggml-vulkan/ 2>/dev/null
echo
echo "=== k5 delta in the two snapshot files (diff vs git HEAD of those files) ==="
git diff --stat ggml/src/ggml-vulkan/vulkan-shaders/types.glsl ggml/src/ggml-vulkan/vulkan-shaders/mul_mat_vec_iq2_xxs.comp 2>/dev/null
echo
echo "=== does tree reference IQ2XXS_DIRECT_GRID outside those 2 files? ==="
grep -rln 'IQ2XXS_DIRECT_GRID' /home/skylar/PS5LM/third_party/llama.cpp/ 2>/dev/null | grep -v k5-snapshot | head
echo
echo "=== fix-stamp.sh content ==="
cat /home/skylar/PS5LM/scripts/fix-stamp.sh 2>/dev/null | head -40
echo
echo "=== build-app.sh: does it always reconfigure? (head) ==="
head -50 /home/skylar/PS5LM/scripts/build-app.sh 2>/dev/null