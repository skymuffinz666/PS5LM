#!/usr/bin/env bash
# tmp-fork-drift4.sh - APR-DMA.md drift between fork docs/ and Windows root.
set -u
cd /home/skylar/PS5LM || exit 1
W=/mnt/d/AIProjects/PS5LM
echo "=== docs/APR-DMA.md (fork) vs root APR-DMA.md (windows) ==="
diff <(git show "9f29b8a:docs/APR-DMA.md") "$W/APR-DMA.md" | head -30
echo "diff_lines=$(diff <(git show "9f29b8a:docs/APR-DMA.md") "$W/APR-DMA.md" | grep -c '^[<>]')"
