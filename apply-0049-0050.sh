#!/bin/bash
cd ~/PS5LM/third_party/llama.cpp || exit 1
find . -name '*.rej' -delete
for P in ../../stage-162/0049-moe-apr-shaders-and-fixes.patch ../../stage-162/0050-parallel-direct-vram-loader.patch; do
  echo "########## $(basename $P) ##########"
  git apply --reject "$P" 2>&1 | grep -iE 'reject|error|Applying patch' | head -30
  echo "--- rejects:"
  for r in $(find . -name '*.rej' 2>/dev/null | sort); do
    echo "  $r : $(grep -c '^@@' "$r") hunks, $(wc -l < "$r") lines"
  done
  find . -name '*.rej' -delete
done
