#!/bin/bash
set -e
cd ~/PS5LM || exit 1
T=third_party/llama.cpp
STAMP="$(git -C "$T" rev-parse --absolute-git-dir)/ps5lm-patches"
state() { { git -C "$T" status --porcelain; git -C "$T" diff; } | git hash-object --stdin; }
newstate="$(state)"
{ echo "$newstate"; for p in patches/*.patch patches/fleet/*.patch; do git hash-object "$p"; done; } > "$STAMP"
echo "stamp refreshed: state=$newstate, $(($(wc -l < "$STAMP")-1)) patches claimed applied"
echo "=== re-run apply-patches.sh (should skip all, rc=0) ==="
R="$HOME/PS5LM"
scripts/apply-patches.sh "$R/$T" "$R"/patches/*.patch "$R"/patches/fleet/*.patch 2>&1 | tail -5
echo "apply-rc=${PIPESTATUS[0]}"
echo "=== dirty count (should be unchanged 106) ==="
git -C "$T" status --porcelain | wc -l
