#!/usr/bin/env bash
# IQ1 campaign build wrappers: relink PPSA99585 (IQ1_S) / PPSA99586 (IQ1_M).
# Logs land in the build dir; run.txt + status.elf land beside them.
set -euo pipefail
cd /mnt/d/AIProjects/PS5LM
out=$1; backup=$2; id=$3
bash ops/apr-ppr/model-build.sh "$out" "$backup" "$id" > "$out/build.log" 2>&1
echo "== $id build.log tail =="
tail -3 "$out/build.log"
echo "run=$(cat "$out/run.txt")"
ls -la "$out/src/eboot.bin" "$out/status.elf"
sha256sum "$out/src/eboot.bin" "$out/status.elf"
echo "BUILD_${id}_DONE"
