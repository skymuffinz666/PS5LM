#!/usr/bin/env bash
set -uo pipefail
echo "=== fix-stamp.sh (full) ==="
cat /home/skylar/PS5LM/fix-stamp.sh 2>/dev/null
echo
echo "=== mtimes: k5 shader files in tree + key host files ==="
cd /home/skylar/PS5LM/third_party/llama.cpp/ggml/src/ggml-vulkan
stat -c '%y  %n' vulkan-shaders/types.glsl vulkan-shaders/mul_mat_vec_iq2_xxs.comp ggml-vulkan.cpp ggml-vulkan-buffers.cpp vulkan-shaders/vulkan-shaders-gen.cpp 2>/dev/null
echo
echo "=== build output mtime ==="
stat -c '%y  %n' /home/skylar/PS5LM/build/app-ps5/title/PPSA99575/eboot.bin 2>/dev/null
echo
echo "=== any stamp/version file in build or source? ==="
find /home/skylar/PS5LM/build/app-ps5 -maxdepth 2 -name '*stamp*' -o -maxdepth 2 -name '*version*' -o -maxdepth 2 -name '*build*id*' 2>/dev/null | head
grep -rn 'PS5LM_BUILD_STAMP\|BUILD_STAMP\|build_stamp\|GIT_STAMP' /home/skylar/PS5LM/scripts/*.sh /home/skylar/PS5LM/fix-stamp.sh /home/skylar/PS5LM/third_party/llama.cpp/CMakeLists.txt 2>/dev/null | head
echo
echo "=== host-side k5 code? grep ggml-vulkan.cpp for direct-grid / shmem / iq2 ==="
grep -n 'IQ2XXS_DIRECT_GRID\|direct_grid\|iq2_xxs\|init_iq_shmem\|grid' /home/skylar/PS5LM/third_party/llama.cpp/ggml/src/ggml-vulkan/ggml-vulkan.cpp 2>/dev/null | head -20