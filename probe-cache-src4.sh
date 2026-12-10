#!/bin/bash
cd /home/skylar/PS5LM/third_party/llama.cpp || exit 1
echo '===== log_stats call site context (1330-1360) ====='
sed -n '1330,1360p' src/llama-moe-cache.cpp
