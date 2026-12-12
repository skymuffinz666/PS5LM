#!/usr/bin/env bash
set -uo pipefail
cd /home/skylar/PS5LM/third_party/llama.cpp/src
echo "=== ctor log lines 900-1000 (guards?) ==="
sed -n '900,1000p' llama-moe-cache.cpp
echo
echo "=== slot_map allocation/init (grep) ==="
grep -n 'slot_map\[\|slot_map.assign\|new int32_t\|alloc_slot_map\|slot_map_cpu' llama-moe-cache.cpp | head -20
