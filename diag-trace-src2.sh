#!/usr/bin/env bash
set -uo pipefail
cd /home/skylar/PS5LM/third_party/llama.cpp/src
echo "=== struct lru (lines ~55-130) ==="
sed -n '50,135p' llama-moe-cache.cpp
echo
echo "=== n_zero definition ==="
grep -n 'n_zero' llama-moe-cache.cpp | head -8
echo
echo "=== where write_trace is called (context 1590-1630) ==="
sed -n '1590,1630p' llama-moe-cache.cpp
echo
echo "=== get_slot_map / lookup path (1360-1420) ==="
sed -n '1360,1420p' llama-moe-cache.cpp
