#!/usr/bin/env bash
set -uo pipefail
LL=/home/skylar/PS5LM/third_party/llama.cpp
SH=$LL/ggml/src/ggml-vulkan/vulkan-shaders
echo "=== 1. device health + model state ==="
echo "health=$(curl -s --noproxy '*' -o /dev/null -w '%{http_code}' --max-time 8 http://192.168.1.44:8081/health)"
curl -s --noproxy '*' --max-time 15 -G 'http://192.168.1.44:8888/api/text' --data-urlencode 'path=/data/PS5LM/app.log' 2>/dev/null | grep -a 'memory when ready\|model .*needs\|mtp-' | tail -5
echo "--- last 8 app.log lines ---"
curl -s --noproxy '*' --max-time 15 -G 'http://192.168.1.44:8888/api/text' --data-urlencode 'path=/data/PS5LM/app.log' 2>/dev/null | tail -8
echo
echo "=== 2. who includes iq_shmem_init.glsl (the no-op) ==="
grep -rn "iq_shmem_init" "$SH" --include=*.glsl --include=*.comp | head
echo
echo "=== 3. iq2_xxs shader files ==="
ls "$SH" | grep -i "iq2_xxs\|iq2-xxs"
echo
echo "=== 4. q8_1 matvec variant for iq2_xxs? ==="
grep -n "iq2_xxs_q8_1\|mul_mat_vecq" "$SH/vulkan-shaders-gen.cpp" | head -10
echo
echo "=== 5. NEEDS_INIT_IQ_SHMEM usage in ggml-vulkan.cpp / gen ==="
grep -rn "NEEDS_INIT_IQ_SHMEM" "$SH" --include=*.comp --include=*.glsl | head
