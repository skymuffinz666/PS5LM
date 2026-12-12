#!/usr/bin/env bash
set -uo pipefail
cd /home/skylar/PS5LM/third_party/llama.cpp/src
echo "=== plan() full (lines 233-360) ==="
sed -n '233,360p' llama-moe-cache.cpp
echo
echo "=== class/CRF fields + half-life + prefill_protect (lines 30-50) ==="
sed -n '30,50p' llama-moe-cache.cpp
echo
echo "=== lookup call site after plan (lines 1630-1700) ==="
sed -n '1630,1700p' llama-moe-cache.cpp
