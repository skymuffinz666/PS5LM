#!/usr/bin/env bash
set -uo pipefail
APP=/home/skylar/PS5LM/ps5
SDK=/home/skylar/PS5LM/.deps/native-ci-src/PS5_Vulkan/.deps/native/ps5-payload-sdk

echo "=== 1. request-file mechanism (ps5lm-app.sh 'request' fn) ==="
sed -n '1,80p' /home/skylar/PS5LM/scripts/ps5lm-app.sh | grep -n -A8 '^request\|request()' 
echo
echo "=== 2. take_request_file + probe_read (probes.cpp / main.cpp) ==="
grep -n 'take_request_file\|\.request\|request-' "$APP/app/main.cpp" | head -10
sed -n '213,320p' "$APP/app/probes.cpp"
echo
echo "=== 3. full libSceGnmDriver symbol list (stubs) ==="
strings -a "$SDK/target/lib/libSceGnmDriver.so" | grep '^sce' | sort -u | head -30
echo
echo "=== 4. any 'Set' clock/freq symbols across ALL SDK libs ==="
for f in "$SDK/target/lib"/*.so; do
  s=$(strings -a "$f" 2>/dev/null | grep -i 'SetGpu\|GpuClock\|SetClock\|ClockFreq\|SetFreq\|BoostClock\|PerfLevel\|SetPerf' | sort -u | head -6)
  [ -n "$s" ] && { echo "--- $(basename $f) ---"; echo "$s"; }
done
echo "(end)"
