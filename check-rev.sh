#!/usr/bin/env bash
# Which patches reverse-check cleanly on the current (base) tree?
set -uo pipefail
cd /home/skylar/PS5LM/third_party/llama.cpp
for f in /home/skylar/PS5LM/patches/*.patch /home/skylar/PS5LM/patches/fleet/*.patch; do
    n=$(basename "$f")
    case "$n" in 0043*) continue ;; esac
    if git apply --reverse --check "$f" 2>/dev/null; then
        echo "REV-OK   $n"
    else
        echo "REV-FAIL $n"
    fi
done
