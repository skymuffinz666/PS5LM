#!/usr/bin/env bash
set -uo pipefail
REPO=/home/skylar/PS5LM/third_party/llama.cpp
SDK=/home/skylar/PS5LM/.deps/native-ci-src/PS5_Vulkan/.deps/native/ps5-payload-sdk

echo "=== 1. prefetch_ranges: non-APR branch (llama-model.cpp 3990-4030) ==="
sed -n '3990,4035p' "$REPO/src/llama-model.cpp"
echo
echo "=== 2. ovl (overlap) gating in moe-cache: APR-only? ==="
grep -n 'ovl\.\|ovl =\|struct overlap\|ovl_active\|apr_overlap\|LLAMA_APR_OVERLAP' "$REPO/src/llama-moe-cache.cpp" | head -25
echo
echo "=== 3. SDK lib stubs: any GPU/clock/perf symbols? ==="
ls "$SDK/target/lib" 2>/dev/null | head -30
for f in "$SDK/target/lib"/libkernel*.so; do
  echo "--- $f ---"
  strings -a "$f" 2>/dev/null | grep -i 'clock\|gpu.*freq\|perf.*hint\|GnmSet\|SetPerf' | sort -u | head -12
done
echo
echo "=== 4. any scePthreadSetPrio / priority range docs in SDK ==="
strings -a "$SDK/target/lib/libkernel.so" 2>/dev/null | grep -i 'prio' | sort -u | head -10
echo
echo "=== 5. CONSOLE.md: PPR / app0 / shadowmount mentions ==="
grep -n 'app0\|PPR\|ppr\|shadow\|ShadowMount\|APR\|ampr' /home/skylar/PS5LM/docs/CONSOLE.md 2>/dev/null | head -20
