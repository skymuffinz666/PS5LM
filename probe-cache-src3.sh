#!/bin/bash
cd /home/skylar/PS5LM/third_party/llama.cpp || exit 1
echo '===== stats emission context (2280-2340) ====='
sed -n '2280,2340p' src/llama-moe-cache.cpp
echo '===== who calls the stats dump ====='
sed -n '2270,2282p' src/llama-moe-cache.cpp
grep -n 'dump_stats\|print_stats\|log_stats' src/llama-moe-cache.cpp src/llama-moe-cache.h 2>/dev/null | head
