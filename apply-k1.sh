#!/usr/bin/env bash
set -euo pipefail
cd /home/skylar/PS5LM/third_party/llama.cpp
mkdir -p /tmp/kernel
git format-patch -1 04586184c --stdout > /tmp/kernel/k1-iq2-gridtables.patch
git format-patch -1 ae81d7f09 --stdout > /tmp/kernel/k2-hoist-dequant.patch
git format-patch -1 b11253a1d --stdout > /tmp/kernel/k3-fa-splitk.patch
wc -l /tmp/kernel/*.patch
echo "=== apply k1 (iq2 grid tables) with --reject ==="
git apply --reject /tmp/kernel/k1-iq2-gridtables.patch 2>&1 | head -20 || true
echo "--- k1 .rej files ---"
find . -name '*.rej' -newer /tmp/kernel/k3-fa-splitk.patch 2>/dev/null | head
find . -name '*.rej' | head
