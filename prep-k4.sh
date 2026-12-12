#!/usr/bin/env bash
set -euo pipefail
SRC=/home/skylar/PS5LM/build/app-ps5/title/PPSA99575/eboot.bin
DST=/mnt/d/AIProjects/PS5LM/deploy-162/eboot-k4.bin
RB=/mnt/d/AIProjects/PS5LM/deploy-162/eboot-k1.bin
echo "=== rollback target (k1) present? ==="
if [ -f "$RB" ]; then ls -la "$RB"; sha256sum "$RB"; else echo "MISSING ROLLBACK $RB"; fi
echo "=== copy k4 eboot ==="
cp "$SRC" "$DST"
ls -la "$DST"
echo "=== k4 sha256 ==="
sha256sum "$DST"
echo "=== shader sanity (strings in eboot) ==="
echo -n "dequant_q4_0_transpose hits: "; strings "$DST" | grep -c 'dequant_q4_0_transpose' || true
echo -n "dequant_q8_0_transpose hits: "; strings "$DST" | grep -c 'dequant_q8_0_transpose' || true
