#!/usr/bin/env bash
set -u
cd /mnt/d/AIProjects/PS5LM || exit 1
echo "=== ops repo remote (expect none) ==="
git remote -v
echo "=== branch ==="
git branch --show-current
echo "=== recent log ==="
git log --oneline -8
echo "=== status (porcelain) ==="
git status --porcelain
echo "=== status count ==="
git status --porcelain | wc -l
