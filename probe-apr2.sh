#!/usr/bin/env bash
set -uo pipefail
REPO=/home/skylar/PS5LM/third_party/llama.cpp
SDK=/home/skylar/PS5LM/.deps/native-ci-src/PS5_Vulkan/.deps/native/ps5-payload-sdk
EBOOT=/home/skylar/PS5LM/build/app-ps5/title/PPSA99575/eboot.bin

echo "=== 1. Is libSceAmpr referenced by the build / eboot? ==="
grep -rn 'Ampr\|ampr' /home/skylar/PS5LM/ps5/CMakeLists.txt /home/skylar/PS5LM/scripts/build-app.sh /home/skylar/PS5LM/scripts/build-llama.sh 2>/dev/null | head -10
strings -a "$EBOOT" 2>/dev/null | grep -i 'ampr\|AprResolve\|AprSubmit\|AprWait\|AprGetFile' | sort -u | head -10
echo "(end strings)"
echo
echo "=== 2. SDK: sceKernelApr + clock + gpu APIs in target/include ==="
grep -rln 'sceKernelApr' "$SDK/target" 2>/dev/null | head -5
grep -rn 'sceKernelApr' "$SDK/target/include" 2>/dev/null | head -10
echo "--- clock/gpu ---"
find "$SDK/target/include" -iname '*gpu*' -o -iname '*clock*' -o -iname '*perf*' -o -iname '*orchestr*' 2>/dev/null | head -15
echo
echo "=== 3. read_ranges implementation (threading?) ==="
grep -n 'read_ranges\|prefetch_ranges\|read_ranges_finish\|read_ranges_begin' "$REPO/src/llama-model.cpp" | head -20
echo
echo "=== 4. moe-cache: how misses are read (read_ranges calls) ==="
grep -n 'read_ranges\|read_ranges_begin\|read_ranges_finish\|prefetch_ranges' "$REPO/src/llama-moe-cache.cpp" | head -20
echo
echo "=== 5. thread-count default logic (patch 0001) ==="
grep -rn 'scePthreadGetaffinity\|n_threads_default\|CPU_COUNT\|cpu_count' "$REPO/src/llama-impl.cpp" "$REPO/ggml/src/ggml-cpu.cpp" 2>/dev/null | head -10
echo
echo "=== 6. pprpack tool ==="
ls /home/skylar/PS5LM/tools/pprpack/ 2>/dev/null
head -60 /home/skylar/PS5LM/tools/pprpack/README.md 2>/dev/null
