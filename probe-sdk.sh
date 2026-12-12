#!/usr/bin/env bash
set -uo pipefail
SDK=/home/skylar/PS5LM/.deps/native-ci-src/PS5_Vulkan/.deps/native/ps5-payload-sdk
echo "=== SDK layout ==="
ls "$SDK" 2>/dev/null
echo
echo "=== include dirs ==="
find "$SDK" -maxdepth 3 -type d -name include 2>/dev/null
INC=$(find "$SDK" -maxdepth 4 -type d -path '*include*' 2>/dev/null | head -1)
echo "INC=$INC"
ls "$INC" 2>/dev/null | head -50
echo
echo "=== APR / AMPR headers ==="
grep -rln 'Apr\|AMPR\|ampr' "$INC" 2>/dev/null | head -10
echo
echo "=== clock / frequency / performance APIs ==="
grep -rn 'ClockFrequency\|SetClock\|clock_freq\|GpuClock\|gpu_clock\|PerfHint\|perf_mode\|ScePerf' "$INC" 2>/dev/null | head -15
echo
echo "=== affinity / priority / cpu APIs ==="
grep -rln 'PthreadSetaffinity\|Getaffinity\|Setprio\|sched_getaffinity\|cpu_set' "$INC" 2>/dev/null | head -10
echo
echo "=== libSceAmpr / apr libs anywhere in deps ==="
find /home/skylar/PS5LM/.deps -iname '*ampr*' 2>/dev/null | head -10
echo
echo "=== apr engine init code (llama-model.cpp 1880-1990) ==="
sed -n '1880,1990p' /home/skylar/PS5LM/third_party/llama.cpp/src/llama-model.cpp
