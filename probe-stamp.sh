#!/usr/bin/env bash
set -uo pipefail
cd /home/skylar/PS5LM/third_party/llama.cpp
gd="$(git rev-parse --absolute-git-dir)"
echo "gitdir: $gd"
ls -la .git 2>/dev/null | head -2
if [ -f "$gd/ps5lm-patches" ]; then
  echo "STAMP line1: $(head -n1 "$gd/ps5lm-patches")"
  echo "STAMP count: $(tail -n +2 "$gd/ps5lm-patches" | wc -l)"
else
  echo "no stamp at $gd/ps5lm-patches"
fi
echo "--- verbose reverse-check of 0001:"
git apply --reverse --check -v /home/skylar/PS5LM/patches/0001-ps5-safe-cpu-defaults.patch 2>&1 | head -10
echo "--- head of 0001 patch:"
head -20 /home/skylar/PS5LM/patches/0001-ps5-safe-cpu-defaults.patch
echo "--- file line endings sample:"
file common/common.cpp src/llama-moe-cache.cpp 2>/dev/null || true
git config core.autocrlf || echo "autocrlf unset"
