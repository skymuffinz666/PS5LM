#!/usr/bin/env bash
# tmp-fork-drift3.sh - full diffs of the remaining drifted tooling files.
set -u
cd /home/skylar/PS5LM || exit 1
W=/mnt/d/AIProjects/PS5LM
for f in ops/apr-ppr/Pack.cs ops/apr-ppr/console.mjs ops/apr-ppr/prod.mjs; do
  echo "=== $f ==="
  diff <(git show "9f29b8a:$f") "$W/$f"
done
