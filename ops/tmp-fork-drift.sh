#!/usr/bin/env bash
# tmp-fork-drift.sh - compare Windows tooling files against fork 9f29b8a.
set -u
cd /home/skylar/PS5LM || exit 1
W=/mnt/d/AIProjects/PS5LM
for f in ops/apr-ppr/Pack.cs ops/apr-ppr/console.mjs ops/apr-ppr/prod.mjs \
         ops/apr-ppr/model-build.sh ops/apr-ppr/model-gate.mjs ops/apr-ppr/README.md \
         ops/apr-ppr/shards.mjs battery-159.js depth-proper.js depth-filler.txt \
         bench/refusal-probe.mjs; do
  if git cat-file -e "9f29b8a:$f" 2>/dev/null; then
    n=$(diff <(git show "9f29b8a:$f") "$W/$f" | grep -c '^[<>]')
    echo "$f drift_lines=$n"
  else
    echo "$f NOT_IN_FORK"
  fi
done
echo ===WINDOWS_OPS===
ls "$W/ops/apr-ppr/"
echo ===FORK_README_ONE_LINE===
git show 9f29b8a -- README.md | tail -8
