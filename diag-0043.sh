#!/usr/bin/env bash
set -u
ROOT=/home/skylar/PS5LM
LL=$ROOT/third_party/llama.cpp
cd "$LL" || exit 1
echo "=== 0043 patch file ==="
ls -la "$ROOT"/patches/0043* 2>/dev/null
echo "=== 0043 hunks touching llama-memory-hybrid-idx.cpp ==="
grep -n 'llama-memory-hybrid-idx\|^@@' "$ROOT"/patches/0043*.patch | head -20
echo "=== reverse-check 0043 (verbose) ==="
git apply --reverse --check -v "$ROOT"/patches/0043*.patch 2>&1 | head -20
echo "=== current llama-memory-hybrid-idx.cpp lines 70-90 ==="
sed -n '70,90p' src/llama-memory-hybrid-idx.cpp
echo "=== stamp head ==="
head -3 "$(git rev-parse --absolute-git-dir)/ps5lm-patches"
