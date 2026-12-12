#!/usr/bin/env bash
f=/tmp/kernel/k2-hoist-dequant.patch
echo "=== hunk headers in patch ==="
grep -n '^@@\|^diff --git' "$f"
echo
echo "=== last 40 lines of patch (hunk 8 region) ==="
tail -40 "$f"
