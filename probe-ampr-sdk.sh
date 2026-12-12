#!/usr/bin/env bash
set -uo pipefail
SDK=/home/skylar/PS5LM/.deps/native-ci-src/PS5_Vulkan/.deps/native/ps5-payload-sdk

echo "=== 1. SDK libs matching ampr/apr ==="
ls "$SDK/target/lib/" | grep -i 'ampr\|apr' || echo "(none)"

echo
echo "=== 2. sceKernelApr* / sceAmpr* symbols in libkernel*.so ==="
for f in "$SDK/target/lib"/libkernel*.so; do
  echo "--- $(basename "$f") ---"
  strings -a "$f" | grep -i 'scekernelapr\|sceampr' | sort -u | head -30
done

echo
echo "=== 3. ALL symbols containing 'Apr' or 'Ampr' across every SDK lib ==="
for f in "$SDK/target/lib"/*.so; do
  s=$(strings -a "$f" 2>/dev/null | grep -i 'Apr\|Ampr' | grep -i 'sce' | sort -u | head -8)
  [ -n "$s" ] && { echo "--- $(basename "$f") ---"; echo "$s"; }
done

echo
echo "=== 4. SDK include headers for ampr/apr ==="
find "$SDK" -iname '*ampr*' -o -iname '*apr*' 2>/dev/null | grep -i '\.h' | head -10

echo
echo "=== 5. what does the stub vs engine expect: grep engine for sceAmpr usage ==="
grep -n 'sceAmpr\|sceKernelApr' /home/skylar/PS5LM/third_party/llama.cpp/src/llama-model.cpp | head -20
