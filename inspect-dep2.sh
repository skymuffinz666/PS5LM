#!/bin/bash
cd ~/PS5LM/third_party/llama.cpp || exit 1
BK=$(ls -d ../../stage-162/backup-iso-* | tail -1)
echo "=== deepseek41 hunks in full-tree backup (stack+162): ==="
grep -c '^diff --git a/src/models/deepseek41.cpp' "$BK/tracked-dirty.diff"
echo "=== deepseek41 diff in backup (should be only 0049's read_streamed change): ==="
awk '/^diff --git a\/src\/models\/deepseek41.cpp/{f=1} f&&/^diff --git/&&!/deepseek41/{f=0} f' "$BK/tracked-dirty.diff" | grep -E '^\+|^-' | grep -iE 'read_streamed|read_ranges|engram_reqs' | head
echo "=== does 0049 moe-cache/graph use read_streamed_rows_cached? ==="
awk '/^diff --git a\/src\/llama-moe-cache.cpp/{f=1} f&&/^diff --git/&&!/llama-moe-cache/{f=0} f' ../../stage-162/0049-moe-apr-shaders-and-fixes.patch | grep -c 'read_streamed_rows_cached'
awk '/^diff --git a\/src\/llama-graph.cpp/{f=1} f&&/^diff --git/&&!/llama-graph/{f=0} f' ../../stage-162/0049-moe-apr-shaders-and-fixes.patch | grep -c 'read_streamed_rows_cached'
echo "=== current deepseek41.cpp: does it still call read_streamed_rows_cached? ==="
grep -n 'read_streamed_rows_cached\|read_ranges' src/models/deepseek41.cpp | head
echo "=== is deepseek41.cpp touched by stack? (diff vs HEAD excluding 0049 hunk) ==="
git diff --stat HEAD -- src/models/deepseek41.cpp
