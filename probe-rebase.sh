#!/usr/bin/env bash
# Feasibility probe: apply the 56-patch stack to a scratch master worktree,
# report per-patch OK / CONFLICT / ALREADY. Does not touch the real submodule.
set -uo pipefail
cd /home/skylar/PS5LM
ROOT=/home/skylar/PS5LM
tree=/home/skylar/master-scratch
ok=0; conf=0; already=0
for p in patches/*.patch patches/fleet/*.patch; do
    [ -e "$p" ] || continue
    abs="$ROOT/$p"
    if git -C "$tree" apply --reverse --check "$abs" 2>/dev/null; then
        already=$((already+1)); echo "ALREADY  $p"
    elif git -C "$tree" apply "$abs" 2>/dev/null; then
        ok=$((ok+1)); echo "OK       $p"
    else
        conf=$((conf+1)); echo "CONFLICT $p"
    fi
done
echo "=== ok=$ok already=$already conflict=$conf ==="
