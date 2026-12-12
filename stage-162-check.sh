#!/bin/bash
cd ~/PS5LM/third_party/llama.cpp || exit 1
for p in 0047-mtp-moe-memory-and-leaks 0048-mtp-decode-and-prefill-perf 0049-moe-apr-shaders-and-fixes 0050-parallel-direct-vram-loader; do
  if git apply --check "../../stage-162/$p.patch" 2>/dev/null; then
    echo "OK         $p"
  else
    echo "CHECK-FAIL $p"
  fi
done
echo "--- 0047 conflict detail (first 25 lines) ---"
git apply --check ../../stage-162/0047-mtp-moe-memory-and-leaks.patch 2>&1 | head -25
