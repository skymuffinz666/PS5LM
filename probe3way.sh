#!/usr/bin/env bash
# --3way feasibility probe: how many patches merge cleanly vs leave markers.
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
    elif git -C "$tree" apply --3way "$abs" >/tmp/a3w.log 2>&1; then
        ok=$((ok+1)); echo "OK3      $p"
    else
        conf=$((conf+1)); echo "CONFLICT $p  ($(grep -c '^<<<<<<<' "$tree/$(git -C "$tree" apply --numstat "$abs" 2>/dev/null | awk '{print $3}' | head -1)" 2>/dev/null)/$(head -1 /tmp/a3w.log | cut -c1-40))"
    fi
done
echo "=== ok3=$ok already=$already conflict=$conf ==="
echo "--- leftover conflict markers in tree ---"
grep -rl '^<<<<<<<' "$tree" --include='*.cpp' --include='*.h' --include='*.c' --include='*.comp' --include='*.glsl' 2>/dev/null | sed "s#$tree/##" | head -40
