#!/bin/bash
cd ~/PS5LM || exit 1
echo "=== 0047 declares read_streamed_rows_cached? ==="
grep -n 'read_streamed_rows_cached' stage-162/0047-mtp-moe-memory-and-leaks.patch | head
echo "=== 0048 declares it? ==="
grep -n 'read_streamed_rows_cached' stage-162/0048-mtp-decode-and-prefill-perf.patch | head
echo "=== 0049 deepseek41 hunk ==="
awk '/^diff --git a\/src\/models\/deepseek41.cpp/{f=1} f&&/^diff --git/&&!/deepseek41/{f=0} f' stage-162/0049-moe-apr-shaders-and-fixes.patch | head -40
echo "=== where is read_streamed_rows_cached declared in FULL tree? (check backup diff) ==="
grep -n 'read_streamed_rows_cached' stage-162/backup-iso-*/tracked-dirty.diff | head
