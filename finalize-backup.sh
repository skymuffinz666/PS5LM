#!/usr/bin/env bash
set -euo pipefail
cd /mnt/d/AIProjects/PS5LM || exit 1
git add backup-ops.sh commit-watch.sh
git commit -m "ops: add backup-ops + commit-watch helpers"
echo "=== HEAD ==="
git log --oneline -1
# refresh the private bundle to the current HEAD so the backup is complete
BK=/mnt/d/AIProjects/ps5lm-ops-backups
NAME=ps5lm-ops-2026-12-11.bundle
git bundle create "$BK/$NAME" --all
git bundle verify "$BK/$NAME"
git bundle list-heads "$BK/$NAME"
ls -la "$BK/$NAME"
echo "=== final ops status ==="
git status --porcelain | head
