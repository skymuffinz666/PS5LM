#!/usr/bin/env bash
cd /home/skylar/PS5LM || exit 1
for f in build-rw.sh cmp-patches.sh diag-stamp.sh; do
  echo "===== $f ====="
  cat "$f"
  echo
done
echo "===== secret scan across to-be-committed files ====="
grep -nEi 'token|secret|password|api[_-]?key|ghp_|github_pat' build-rw.sh cmp-patches.sh diag-stamp.sh fix-stamp.sh patches/0109-vulkan-iq-gridtables-storage-buffer.patch || echo "no secret-like strings"
