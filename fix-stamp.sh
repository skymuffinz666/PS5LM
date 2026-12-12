#!/usr/bin/env bash
set -euo pipefail
cd "$HOME/PS5LM/third_party/llama.cpp"
gd=$(git rev-parse --absolute-git-dir)
stamp="$gd/ps5lm-patches"
cur=$({ git status --porcelain; git diff; } | git hash-object --stdin)
# Preserve the applied-patch list (lines 2+), refresh the state line (line 1).
tail -n +2 "$stamp" > "$stamp.new"
{ printf '%s\n' "$cur"; cat "$stamp.new"; } > "$stamp"
rm -f "$stamp.new"
echo "stamp refreshed: state=$cur, patches=$(tail -n +2 "$stamp" | wc -l)"
head -1 "$stamp"