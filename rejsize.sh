#!/usr/bin/env bash
tree=/home/skylar/master-scratch
echo "=== total rejected lines ==="
find "$tree" -name '*.rej' -exec cat {} + | wc -l
echo "=== per-file rej line counts (desc) ==="
for f in $(find "$tree" -name '*.rej'); do
    echo "$(grep -c '' "$f") ${f#$tree/}"
done | sort -rn | head -40
