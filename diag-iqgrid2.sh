#!/usr/bin/env bash
set -uo pipefail
LL=/home/skylar/PS5LM/third_party/llama.cpp
echo "=== 1. k1 full ggml-vulkan.cpp diff (the 59 lines) ==="
git -C "$LL" show 04586184c -- ggml/src/ggml-vulkan/ggml-vulkan.cpp | grep -E "^[+-]" | grep -vE "^[+-]{3}" | head -80
echo
echo "=== 2. wg_size_subgroup16 / matvec wg size ==="
grep -n "wg_size_subgroup16\s*=\|wg_size_subgroup16 =" "$LL/ggml/src/ggml-vulkan/ggml-vulkan.cpp" | head -5
grep -n "const.*wg_size_subgroup16" "$LL/ggml/src/ggml-vulkan/ggml-vulkan.cpp" | head -5
echo
echo "=== 3. NUM_ROWS / NUM_COLS specialization for matvec ==="
grep -n "NUM_ROWS\|num_rows" "$LL/ggml/src/ggml-vulkan/ggml-vulkan.cpp" | grep -i "mat_vec\|spec\|push" | head -10
echo
echo "=== 4. model identity / tensor types ==="
grep -rn "gguf\|IQ2_XXS\|iq2_xxs\|Qwen\|qwen" /mnt/d/AIProjects/PS5LM/upstream-watch.md | grep -iv "q4_0\|kv" | head -15
echo "--- app.log tensor-type lines from device ---"
curl -s --noproxy '*' --max-time 15 -G 'http://192.168.1.44:8888/api/text' --data-urlencode 'path=/data/PS5LM/app.log' 2>/dev/null | grep -aiE "llm_load|load_tensors|offload|tensor.*type|gguf|model.*size|IQ2|F16|Q4|Q8|embedding|output" | head -30
