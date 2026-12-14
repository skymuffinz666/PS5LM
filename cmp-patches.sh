#!/usr/bin/env bash
set -uo pipefail
cd "$HOME/PS5LM/third_party/llama.cpp"
gd=$(git rev-parse --absolute-git-dir)
stamp="$gd/ps5lm-patches"
echo "=== stamp patch hashes (lines 2+) ==="
tail -n +2 "$stamp" | sort > /tmp/stamp_hashes.txt
wc -l /tmp/stamp_hashes.txt
echo "=== current patch file hashes ==="
cd "$HOME/PS5LM"
for p in patches/*.patch patches/fleet/*.patch; do
  [ -e "$p" ] || continue
  git hash-object "$p"
done | sort > /tmp/cur_hashes.txt
wc -l /tmp/cur_hashes.txt
echo "=== in current but NOT in stamp (would be applied) ==="
comm -13 /tmp/stamp_hashes.txt /tmp/cur_hashes.txt
echo "=== in stamp but NOT in current (stale) ==="
comm -23 /tmp/stamp_hashes.txt /tmp/cur_hashes.txt