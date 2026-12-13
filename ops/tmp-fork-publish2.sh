#!/usr/bin/env bash
# tmp-fork-publish2.sh - verify 3f2b98d and add the missing bench receipts.
set -eu
cd /home/skylar/PS5LM
W=/mnt/d/AIProjects/PS5LM
PUB=/tmp/forkpub2
echo ===VERIFY_HEADINGS===
git show 3f2b98d:docs/APR-DMA.md | grep -n '^## '
echo ===VERIFY_README_LINKS===
git show 3f2b98d:ops/apr-ppr/README.md | grep -n 'APR-DMA'
echo ===VERIFY_GATE_SHA===
a=$(git show 3f2b98d:gate-iq3-pair.js | sha256sum | cut -d' ' -f1)
b=$(sha256sum "$W/gate-iq3-pair.js" | cut -d' ' -f1)
echo "fork=$a windows=$b"
[ "$a" = "$b" ] && echo GATE_SHA_MATCH || { echo GATE_SHA_MISMATCH; exit 1; }

# Follow-up: the bench receipts the published digest references.
rm -rf "$PUB"
git worktree prune
git worktree add --detach "$PUB" 3f2b98d >/dev/null
cd "$PUB"
cp "$W/bench/apr-iq3-01.json" "$W/bench/battery-159-apr-iq3-01-iq2.json" \
   "$W/bench/battery-159-apr-iq3-01-iq3.json" "$W/bench/bench-depth-screen-apr-iq3-01-iq2.json" \
   "$W/bench/bench-depth-screen-apr-iq3-01-iq2-warm.json" "$W/bench/bench-depth-screen-apr-iq3-01-iq3.json" \
   "$W/bench/bench-depth-screen-apr-iq3-01-iq3-warm.json" bench/
git add -A
git status --porcelain
git commit -q -m "docs: add apr-iq3-01 bench receipts referenced by the verdict digest"
PUSH_SHA=$(git rev-parse HEAD)
echo "PUSH_SHA=$PUSH_SHA"
git push fork HEAD:main
echo ===REMOTE===
git ls-remote fork main
cd /home/skylar/PS5LM
git worktree remove "$PUB"
git worktree prune
echo PUBLISH2_DONE
