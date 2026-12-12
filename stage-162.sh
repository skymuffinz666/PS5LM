#!/bin/bash
set -e
cd ~/PS5LM
mkdir -p stage-162
SHA=3354cfac179bce201b6867770fd488615a580a79
for p in 0047-mtp-moe-memory-and-leaks 0048-mtp-decode-and-prefill-perf 0049-moe-apr-shaders-and-fixes 0050-parallel-direct-vram-loader; do
  curl -sL "https://github.com/cobanov/PS5LM/raw/$SHA/patches/$p.patch" -o "stage-162/$p.patch"
  lines=$(wc -l < "stage-162/$p.patch")
  bytes=$(stat -c%s "stage-162/$p.patch")
  echo "$p : $lines lines, $bytes bytes"
done
echo "--- apply-check against third_party/llama.cpp (current stack) ---"
cd third_party/llama.cpp
for p in 0047-mtp-moe-memory-and-leaks 0048-mtp-decode-and-prefill-perf 0049-moe-apr-shaders-and-fixes 0050-parallel-direct-vram-loader; do
  if git apply --check "../../../stage-162/$p.patch" 2>/dev/null; then
    echo "OK         $p"
  else
    echo "CHECK-FAIL $p"
  fi
done
