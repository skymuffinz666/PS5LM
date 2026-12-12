#!/usr/bin/env bash
set -uo pipefail
cd /home/skylar/PS5LM/third_party/llama.cpp/src
echo "=== trace open/write/flush ==="
grep -n 'moe_cold_trace\|trace' llama-moe-cache.cpp | grep -iv 'emulat' | head -30
echo
echo "=== lines 690-710 (trace env parse?) ==="
sed -n '690,712p' llama-moe-cache.cpp
echo
echo "=== lines 1310-1360 (trace record write) ==="
sed -n '1310,1360p' llama-moe-cache.cpp
echo
echo "=== alloc_size / min_size_mib / n_slots init ==="
sed -n '1050,1080p' llama-moe-cache.cpp
sed -n '700,730p' llama-moe-cache.cpp
