#!/bin/bash
cd /home/skylar/PS5LM/third_party/llama.cpp || exit 1
echo '===== ngram_mod struct defaults ====='
grep -rn -B2 -A10 'ngram_mod' include/llama.h common/common.h 2>/dev/null | head -50
echo '===== shadow/APR telemetry logging ====='
grep -n -B4 -A6 'shadow_hit_k\b' src/llama-moe-cache.cpp | grep -B4 -A6 'LOG' | head -60
echo '===== where stats are printed (search log lines mentioning shadow or APR) ====='
grep -n 'LLAMA_LOG.*[Ss]hadow\|LLAMA_LOG.*APR\|LLAMA_LOG.*prefetch' src/llama-moe-cache.cpp | head -20
echo '===== APR-GPU overlap default ====='
grep -n -B3 -A3 'apr_overlap_gpu' src/llama-moe-cache.cpp | head -40
