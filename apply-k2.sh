#!/usr/bin/env bash
set -uo pipefail
cd /home/skylar/PS5LM/third_party/llama.cpp
echo "=== k1 .rej check ==="
find . -name '*.rej' | wc -l
echo "=== apply k2 (hoist dequant) with --reject ==="
git apply --reject /tmp/kernel/k2-hoist-dequant.patch 2>&1 | head -30 || true
echo "--- k2 .rej files ---"
find . -name '*.rej'
