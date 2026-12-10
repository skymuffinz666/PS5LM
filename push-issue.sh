#!/bin/bash
# Reads token from temp file; pushes main to fork; creates upstream issue from payload file.
# Never echoes the token.
TOKFILE=/mnt/c/Users/skyla/AppData/Local/Temp/ps5lm-ghtok.txt
PAYLOAD=/mnt/d/AIProjects/PS5LM/issue-payload.json
T=$(cat "$TOKFILE") || exit 1
cd ~/PS5LM || { echo 'CD FAIL'; exit 1; }

echo '=== push main to fork ==='
out=$(git push "https://x-access-token:${T}@github.com/skymuffinz666/PS5LM.git" main 2>&1)
rc=$?
echo "${out//$T/***}"
echo "push rc=$rc"
echo "fork main now: $(git ls-remote https://github.com/skymuffinz666/PS5LM.git refs/heads/main | head -1)"
[ $rc -ne 0 ] && exit $rc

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
  grep -o '"number": *[0-9]*' /tmp/issue-resp.json | head -1
else
  head -c 400 /tmp/issue-resp.json
fi
rm -f /tmp/issue-resp.json
