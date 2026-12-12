#!/bin/bash
cd ~/PS5LM/stage-162 || exit 1
for p in 0047*.patch 0048*.patch 0049*.patch 0050*.patch; do
  echo "=== $p files:"
  grep '^diff --git' "$p" | sed 's|diff --git a/||;s| b/.*||' | sort -u
done
echo "=== submodule dirty-file count:"
git -C ~/PS5LM/third_party/llama.cpp status --porcelain | wc -l
echo "=== submodule HEAD:"
git -C ~/PS5LM/third_party/llama.cpp log --oneline -1
echo "=== untracked in submodule (first 20):"
git -C ~/PS5LM/third_party/llama.cpp status --porcelain | grep '^??' | head -20
