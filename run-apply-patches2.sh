#!/bin/bash
cd ~/PS5LM || exit 1
R="$HOME/PS5LM"
echo "=== apply-patches.sh with ABSOLUTE paths (as build-app.sh does) ==="
scripts/apply-patches.sh "$R/third_party/llama.cpp" "$R"/patches/*.patch "$R"/patches/fleet/*.patch 2>&1 | tail -20
echo "apply-rc=${PIPESTATUS[0]}"
echo "=== dirty count ==="
git -C third_party/llama.cpp status --porcelain | wc -l
echo "=== key #162 symbols still present? ==="
grep -c 'is_kpool_direct_view' third_party/llama.cpp/src/llama-memory-hybrid-idx.h
grep -c 'can_defer_process' third_party/llama.cpp/common/speculative.cpp
grep -c 'compute_mtp_budget_split' third_party/llama.cpp/src/llama-moe-cache.cpp
grep -c 'LLAMA_PARALLEL_LOAD\|read_streamed_rows_cached' third_party/llama.cpp/src/llama-model.cpp
