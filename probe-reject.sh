#!/usr/bin/env bash
# Reset scratch to clean master, apply stack with --reject, list rejected hunks.
set -uo pipefail
cd /home/skylar/PS5LM
ROOT=/home/skylar/PS5LM
tree=/home/skylar/master-scratch
git -C "$tree" checkout -- . 2>/dev/null
git -C "$tree" clean -fdq 2>/dev/null
git -C "$tree" checkout --detach origin/master 2>&1 | tail -1
find "$tree" -name '*.rej' -delete 2>/dev/null
nrej=0
for p in patches/*.patch patches/fleet/*.patch; do
    [ -e "$p" ] || continue
    abs="$ROOT/$p"
    if git -C "$tree" apply --reverse --check "$abs" 2>/dev/null; then
        continue
    fi
    if ! git -C "$tree" apply --reject "$abs" >/dev/null 2>&1; then
        :
    fi
done
echo "=== rejected hunks (.rej files) ==="
find "$tree" -name '*.rej' | sed "s#$tree/##" | sort
echo "=== total .rej files: $(find "$tree" -name '*.rej' | wc -l) ==="
