#!/usr/bin/env bash
set -uo pipefail
cd /home/skylar/PS5LM/third_party/llama.cpp/src
echo "=== cpu_share / shadow_k / crf_half_life defaults + init ==="
grep -n 'cpu_share\|shadow_k\|shadow_k2\|crf_half_life\|n_class\s*=\|n_zero\s*=\|shadow_prev_uncached' llama-moe-cache.cpp | head -40
echo
echo "=== use() / class_of() / victim() / make_key ==="
grep -n 'void use\|int32_t class_of\|victim(\|make_key\|key_layer\|key_expert' llama-moe-cache.cpp | head -12
echo
echo "=== lines around use/class_of/victim defs ==="
sed -n '136,232p' llama-moe-cache.cpp
