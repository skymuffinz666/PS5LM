#!/usr/bin/env bash
set -u
cd /home/skylar/PS5LM/third_party/llama.cpp || exit 1
echo "=== HEAD / base ==="
git rev-parse HEAD
git rev-parse --abbrev-ref HEAD
git cat-file -t d2bceda3d 2>&1 | head -1
echo "=== dirty count ==="
git status --porcelain | wc -l
echo "=== remotes ==="
git remote -v
echo "=== origin/master before fetch ==="
git rev-parse origin/master 2>&1 | head -1
echo "=== fetch origin (quiet) ==="
git fetch origin 2>&1 | tail -8
echo "=== origin/master after fetch ==="
git rev-parse origin/master 2>&1 | head -1
echo "=== commits d2bceda3d..origin/master ==="
git rev-list --count d2bceda3d..origin/master 2>&1
