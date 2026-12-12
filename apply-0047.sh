#!/bin/bash
cd ~/PS5LM/third_party/llama.cpp || exit 1
P=../../stage-162/0047-mtp-moe-memory-and-leaks.patch
echo "=== git apply --reject 0047 ==="
git apply --reject "$P" 2>&1 | tail -20
echo
echo "=== .rej files produced ==="
find . -name '*.rej' -newer "$P" 2>/dev/null | sort
echo
echo "=== reject hunk counts per file ==="
for r in $(find . -name '*.rej' 2>/dev/null); do
  echo "$r : $(grep -c '^@@' "$r") rejected hunks, $(wc -l < "$r") lines"
done
