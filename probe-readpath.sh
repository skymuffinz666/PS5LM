#!/usr/bin/env bash
set -uo pipefail
REPO=/home/skylar/PS5LM/third_party/llama.cpp
APP=/home/skylar/PS5LM/ps5

echo "=== 1. where 'pool free' is logged ==="
grep -rn 'pool free' "$APP" "$REPO/src" "$REPO/tools" "$REPO/common" 2>/dev/null | grep -v Binary | head -5
echo
echo "=== 2. llama_model::read_ranges dispatch (3940-3995) ==="
sed -n '3940,3995p' "$REPO/src/llama-model.cpp"
echo
echo "=== 3. apr->read_ranges: the non-APR fallback inside the engine (2413-2470) ==="
sed -n '2405,2475p' "$REPO/src/llama-model.cpp"
echo
echo "=== 4. thread default logic (patch 0001) ==="
grep -rn 'Getaffinity\|getaffinity\|n_threads.*default\|default.*n_threads\|CPU_COUNT' "$REPO/ggml/src/ggml-cpu.cpp" "$REPO/common/common.cpp" "$REPO/src/llama-impl.cpp" 2>/dev/null | head -10
grep -rn 'PROSPERO' "$REPO/ggml/src/ggml-cpu.cpp" 2>/dev/null | head -10
