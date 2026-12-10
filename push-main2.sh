#!/bin/bash
TOKFILE=/mnt/c/Users/skyla/AppData/Local/Temp/ps5lm-ghtok.txt
T=$(cat "$TOKFILE") || exit 1
cd ~/PS5LM || { echo 'CD FAIL'; exit 1; }

git fetch origin || { echo 'FETCH FAIL'; exit 1; }
echo "origin/main now: $(git log --oneline -1 origin/main)"

WT=/tmp/ps5lm-pushwt
git worktree remove --force "$WT" 2>/dev/null
rm -rf "$WT"
git worktree add --detach "$WT" origin/main || { echo 'WORKTREE FAIL'; exit 1; }

git -C "$WT" checkout d353bf0dda8882f77900862441a6f7a0be8c13d8 -- docs/QWEN4-TUNING-FINDINGS.md || { echo 'CHECKOUT FAIL'; exit 1; }
git -C "$WT" commit -m "docs: Qwen4-35B-A3B UD-IQ2_XXS tuning campaign findings on PS5 (FW 13.00)" -q || { echo 'COMMIT FAIL'; exit 1; }
echo "rebased commit: $(git -C "$WT" log --oneline -1)"

ok=0
out=''
for i in 1 2 3; do
  if out=$(git -C "$WT" push "https://x-access-token:${T}@github.com/skymuffinz666/PS5LM.git" HEAD:main 2>&1); then ok=1; break; fi
  echo "push attempt $i failed, retry in 6s"
  sleep 6
done
echo "${out//$T/***}"
if [ "$ok" = 1 ]; then echo PUSH_OK; else echo PUSH_FAIL; fi

git worktree remove --force "$WT" 2>/dev/null
git worktree prune
echo "fork main now: $(git ls-remote https://github.com/skymuffinz666/PS5LM.git refs/heads/main 2>&1 | head -1)"
echo "local main (untouched): $(git rev-parse main)"
exit $((1 - ok))
