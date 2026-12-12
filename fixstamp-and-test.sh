#!/usr/bin/env bash
set -uo pipefail
cd /home/skylar/PS5LM
echo "=== fix stamp ==="
bash fix-stamp.sh
echo "=== test apply-patches skips cleanly (want no errors) ==="
bash scripts/apply-patches.sh third_party/llama.cpp /home/skylar/PS5LM/patches/*.patch /home/skylar/PS5LM/patches/fleet/*.patch > /tmp/ap.log 2>&1
echo "apply rc=$?"
echo "--- apply output (want empty) ---"
cat /tmp/ap.log
