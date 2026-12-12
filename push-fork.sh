#!/usr/bin/env bash
set -euo pipefail
cd /home/skylar/PS5LM || exit 1
echo "=== pushing main -> fork/main ==="
git push fork main 2>&1
echo "=== verify remote tip ==="
git ls-remote fork refs/heads/main
echo "=== local HEAD ==="
git rev-parse HEAD
