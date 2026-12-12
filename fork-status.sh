#!/usr/bin/env bash
set -u
cd /home/skylar/PS5LM || exit 1
echo "=== FORK branch/remote ==="
git branch --show-current
git remote -v | grep -i fork
echo
echo "=== FORK status (short) ==="
git status --porcelain
echo
echo "=== FORK untracked tooling scripts present? ==="
for f in build-rw.sh cmp-patches.sh diag-stamp.sh fix-stamp.sh; do
  if [ -f "$f" ]; then echo "PRESENT $f"; else echo "absent  $f"; fi
done
echo
echo "=== FORK submodule refs (parent-recorded) ==="
git ls-tree HEAD third_party/llama.cpp ftpsrv 2>/dev/null
echo
echo "=== FORK HEAD ==="
git rev-parse HEAD
