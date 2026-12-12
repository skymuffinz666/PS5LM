#!/bin/bash
cd ~/PS5LM/third_party/llama.cpp || exit 1
P=../../stage-162/0049-moe-apr-shaders-and-fixes.patch
# Extract 0049's deepseek41.cpp section into a standalone patch.
awk '/^diff --git a\/src\/models\/deepseek41.cpp/{f=1} f&&/^diff --git/&&!/deepseek41/{f=0} f' "$P" > /tmp/ds41.patch
echo "=== extracted patch ($(wc -l < /tmp/ds41.patch) lines) ==="
head -6 /tmp/ds41.patch
echo "=== reverse-apply ==="
git apply -R /tmp/ds41.patch && echo "REVERSE OK" || { echo "REVERSE FAILED"; exit 1; }
echo "=== verify: read_streamed gone, read_ranges back ==="
grep -n 'read_streamed_rows_cached' src/models/deepseek41.cpp || echo "  read_streamed_rows_cached: GONE (good)"
grep -n 'read_ranges\|engram_reqs' src/models/deepseek41.cpp | head -3
echo "=== deepseek41 now matches stack-only? (diff vs HEAD should be stack-only, no read_streamed) ==="
git diff HEAD -- src/models/deepseek41.cpp | grep -c 'read_streamed_rows_cached'
echo "DS41-REVERT DONE"
