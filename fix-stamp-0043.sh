#!/usr/bin/env bash
set -euo pipefail
ROOT=/home/skylar/PS5LM
LL=$ROOT/third_party/llama.cpp
STAMP="$(git -C "$LL" rev-parse --absolute-git-dir)/ps5lm-patches"
P43="$(ls "$ROOT"/patches/0043*.patch)"
h43="$(git -C "$LL" hash-object "$P43")"
echo "0043 hash: $h43"
if grep -qx "$h43" "$STAMP"; then
  echo "0043 already in stamp"
else
  echo "$h43" >> "$STAMP"
  echo "appended 0043 to stamp"
fi
echo "stamp lines: $(wc -l < "$STAMP")"
echo "=== dry-run apply-patches (should be silent, rc=0) ==="
"$ROOT/scripts/apply-patches.sh" "$LL" "$ROOT"/patches/*.patch "$ROOT"/patches/fleet/*.patch
echo "apply-patches dry-run: OK rc=$?"
