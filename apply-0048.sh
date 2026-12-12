#!/bin/bash
cd ~/PS5LM/third_party/llama.cpp || exit 1
P=../../stage-162/0048-mtp-decode-and-prefill-perf.patch
echo "=== git apply --reject 0048 ==="
git apply --reject "$P" 2>&1 | grep -iE 'reject|error|Applying patch' | head -40
echo
echo "=== .rej files ==="
for r in $(find . -name '*.rej' 2>/dev/null | sort); do
  echo "$r : $(grep -c '^@@' "$r") hunks, $(wc -l < "$r") lines"
done
