#!/usr/bin/env bash
# tmp-fork-drift2.sh - show the actual drift content.
set -u
cd /home/skylar/PS5LM || exit 1
W=/mnt/d/AIProjects/PS5LM
for f in battery-159.js depth-proper.js ops/apr-ppr/model-build.sh; do
  echo "=== $f ==="
  diff <(git show "9f29b8a:$f") "$W/$f"
done
echo "=== ops/apr-ppr/README.md ==="
diff <(git show "9f29b8a:ops/apr-ppr/README.md") "$W/ops/apr-ppr/README.md" | head -40
