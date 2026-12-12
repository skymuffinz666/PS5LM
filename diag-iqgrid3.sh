#!/usr/bin/env bash
set -uo pipefail
echo "=== 1. live app args on device ==="
curl -s --noproxy '*' --max-time 15 -G 'http://192.168.1.44:8888/api/text' --data-urlencode 'path=/data/PS5LM/app-args.txt' 2>/dev/null | head -40
echo
echo "=== 2. app.log startup banner (first 60 lines) ==="
curl -s --noproxy '*' --max-time 20 -G 'http://192.168.1.44:8888/api/text' --data-urlencode 'path=/data/PS5LM/app.log' 2>/dev/null | head -60
echo
echo "=== 3. mul_mmq.comp structure ==="
LL=/home/skylar/PS5LM/third_party/llama.cpp
SH=$LL/ggml/src/ggml-vulkan/vulkan-shaders
sed -n '1,60p' "$SH/mul_mmq.comp"
echo "--- around init_iq_shmem call (line 135) ---"
sed -n '120,160p' "$SH/mul_mmq.comp"
echo
echo "=== 4. mul_mmq wg size / tile dispatch in ggml-vulkan.cpp ==="
grep -n "mul_mmq\|MMQ" "$LL/ggml/src/ggml-vulkan/ggml-vulkan.cpp" | head -20
