#!/usr/bin/env bash
set -u
ROOT=/home/skylar/PS5LM
LL=$ROOT/third_party/llama.cpp
STAMP="$(git -C "$LL" rev-parse --absolute-git-dir)/ps5lm-patches"
echo "stamp file: $STAMP"
echo "--- line 1 (state) ---"
head -1 "$STAMP"
echo "--- 0043 hash in known-list (expect 1) ---"
P43="$(ls "$ROOT"/patches/0043*.patch)"
h43="$(git -C "$LL" hash-object "$P43")"
grep -cx "$h43" "$STAMP"
echo "--- total lines (expect 57) ---"
wc -l < "$STAMP"
echo "--- apply-patches dry-run (as build-app.sh invokes it) ---"
"$ROOT/scripts/apply-patches.sh" "$LL" "$ROOT"/patches/*.patch "$ROOT"/patches/fleet/*.patch 2>&1 | tail -4
echo "dry-run rc=$?"
