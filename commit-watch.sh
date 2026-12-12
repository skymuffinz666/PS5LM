#!/usr/bin/env bash
set -euo pipefail
cd /mnt/d/AIProjects/PS5LM || exit 1
git add upstream-watch.md
git commit -m "watch: record k1 GitHub sync (patch 0109, fork push 38c1cea, ops bundle)"
git log --oneline -2
echo "=== status ==="
git status --porcelain | head
