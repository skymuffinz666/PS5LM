#!/usr/bin/env bash
set -uo pipefail
APP=/home/skylar/PS5LM/ps5
SDK=/home/skylar/PS5LM/.deps/native-ci-src/PS5_Vulkan/.deps/native/ps5-payload-sdk

echo "=== 1. how probes are triggered (probes.cpp + app wiring) ==="
grep -n 'bench-read\|bench_read\|probe' "$APP/app/probes.cpp" 2>/dev/null | head -15
grep -rn 'bench-read\|probe' "$APP/app/main.cpp" 2>/dev/null | head -15
ls /home/skylar/PS5LM/scripts/ps5lm-app.sh 2>/dev/null && grep -n 'bench\|probe' /home/skylar/PS5LM/scripts/ps5lm-app.sh | head -10
echo
echo "=== 2. past bench-read results in logs? ==="
grep -l 'bench-read\|bench_read' /home/skylar/PS5LM/*.log /home/skylar/PS5LM/variant-logs/*.log /home/skylar/PS5LM/bench/*.txt 2>/dev/null | head -5
grep -h 'MB/s\|reads/s\|p99' /home/skylar/PS5LM/app*.log 2>/dev/null | head -10
echo
echo "=== 3. GPU clock / perf symbols in GnmDriver + SysCore stubs ==="
for lib in libSceGnmDriver libSceGnmDriverForNeoMode libSceSysCore libSceSysmodule; do
  f=$(find "$SDK/target/lib" -name "$lib.so" 2>/dev/null | head -1)
  [ -n "$f" ] && { echo "--- $lib ---"; strings -a "$f" | grep -i 'clock\|freq\|perf\|gpu.*set\|set.*gpu\|boost\|power' | sort -u | head -12; }
done
echo
echo "=== 4. patch 0001 current default-thread logic ==="
grep -rn 'Getaffinity\|popcount\|__builtin_popcount\|n_thread' /home/skylar/PS5LM/patches/0001-ps5-safe-cpu-defaults.patch 2>/dev/null | head -12
ls /home/skylar/PS5LM/patches/ | head -8
echo
echo "=== 5. does the app log the affinity mask anywhere? ==="
grep -rn 'affinity\|mask' "$APP/app/main.cpp" "$APP/app/probes.cpp" 2>/dev/null | head -8
