#!/bin/bash
# Syncs the findings doc addendum into the repo, commits to main, pushes to the fork,
# and files the crash issue upstream. Reads the token from a temp file; never echoes it.
TOKFILE=/mnt/c/Users/skyla/AppData/Local/Temp/ps5lm-ghtok.txt
PAYLOAD=/mnt/d/AIProjects/PS5LM/issue-crash-payload.json
T=$(cat "$TOKFILE") || exit 1

echo '=== sync doc + commit ==='
cp /mnt/d/AIProjects/PS5LM/findings-ps5lm-qwen4.md ~/PS5LM/docs/QWEN4-TUNING-FINDINGS.md || { echo 'CP FAIL'; exit 1; }
cd ~/PS5LM || { echo 'CD FAIL'; exit 1; }
git add docs/QWEN4-TUNING-FINDINGS.md
git commit -q -m "docs: addendum - cache-disk (0020) crashes the server on idle-slot state save (Qwen4-35B-A3B); stale quit-file note" || { echo 'COMMIT FAIL (nothing to commit?)'; git log --oneline -2; exit 1; }
git log --oneline -3

echo '=== push main to fork ==='
out=$(git push "https://x-access-token:${T}@github.com/skymuffinz666/PS5LM.git" main 2>&1)
rc=$?
echo "${out//$T/***}"
echo "push rc=$rc"
[ $rc -ne 0 ] && exit $rc
git ls-remote "https://x-access-token:${T}@github.com/skymuffinz666/PS5LM.git" refs/heads/main | sed "s/${T}/***/g"

echo '=== create upstream issue ==='
code=$(curl -s -o /tmp/issue-resp.json -w '%{http_code}' \
  -X POST 'https://api.github.com/repos/cobanov/PS5LM/issues' \
  -H "Authorization: Bearer $T" \
  -H 'Accept: application/vnd.github+json' \
  -H 'User-Agent: ps5lm-tuning-campaign' \
  -H 'Content-Type: application/json' \
  --data-binary @"$PAYLOAD")
echo "http $code"
if [ "$code" = "201" ]; then
  grep -o '"html_url": *"[^"]*"' /tmp/issue-resp.json | head -1
else
  head -c 400 /tmp/issue-resp.json
fi
rm -f /tmp/issue-resp.json
