#!/bin/bash
# Syncs round-2 findings addendum into the repo, commits to main, pushes to fork.
# Reads the token from a temp file; never echoes it.
TOKFILE=/mnt/c/Users/skyla/AppData/Local/Temp/ps5lm-ghtok.txt
T=$(cat "$TOKFILE") || exit 1

echo '=== sync doc + commit ==='
cp /mnt/d/AIProjects/PS5LM/findings-ps5lm-qwen4.md ~/PS5LM/docs/QWEN4-TUNING-FINDINGS.md || { echo 'CP FAIL'; exit 1; }
cd ~/PS5LM || { echo 'CD FAIL'; exit 1; }
git add docs/QWEN4-TUNING-FINDINGS.md
git commit -q -m "docs: round-2 addendum - -c 98304 + moe-cache 7168 adopted (prefill -30-36%, hot depth +2); 7680 declined on headroom floor" || { echo 'COMMIT FAIL'; git log --oneline -2; exit 1; }
git log --oneline -3

echo '=== push main to fork ==='
out=$(git push "https://x-access-token:${T}@github.com/skymuffinz666/PS5LM.git" main 2>&1)
rc=$?
echo "${out//$T/***}"
echo "push rc=$rc"
[ $rc -ne 0 ] && exit $rc
git ls-remote "https://x-access-token:${T}@github.com/skymuffinz666/PS5LM.git" refs/heads/main | sed "s/${T}/***/g"
