#!/usr/bin/env bash
set -euo pipefail
cd /mnt/d/AIProjects/PS5LM || exit 1
git add finalize-backup.sh
git commit -m "ops: add finalize-backup helper"
BK=/mnt/d/AIProjects/ps5lm-ops-backups
NAME=ps5lm-ops-2026-12-11.bundle
git bundle create "$BK/$NAME" --all
git bundle verify "$BK/$NAME" >/dev/null && echo "bundle OK"
git bundle list-heads "$BK/$NAME"
echo "=== HEAD ==="
git log --oneline -1
echo "=== final ops status (expect clean) ==="
git status --porcelain | head
echo "done"
