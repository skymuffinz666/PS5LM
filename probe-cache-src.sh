#!/bin/bash
cd /home/skylar/PS5LM/third_party/llama.cpp || exit 1
echo '===== 1. CRF/class + prefill-protect logic (llama-moe-cache.cpp 20-80) ====='
sed -n '20,80p' src/llama-moe-cache.cpp
echo '===== 2. prefill protect decision (240,290) ====='
sed -n '240,290p' src/llama-moe-cache.cpp
echo '===== 3. prefetch struct defaults (500,560) ====='
sed -n '500,560p' src/llama-moe-cache.cpp
echo '===== 4. init + effective-config log line (960,1060) ====='
sed -n '960,1060p' src/llama-moe-cache.cpp
echo '===== 5. CACHE_TRACE usages ====='
grep -rn 'MOE_CACHE_TRACE\|cache_trace' src/ | head -20
echo '===== 6. pf_mode decision logic (2060,2130) ====='
sed -n '2060,2130p' src/llama-moe-cache.cpp
echo '===== 7. ngram_mod defaults (llama.h) ====='
grep -n -A12 'struct.*ngram_mod\|ngram_mod {' include/llama.h | head -40
echo '===== 8. ngram-mod arg parsing (common/arg.cpp 4370,4410) ====='
sed -n '4370,4410p' common/arg.cpp
