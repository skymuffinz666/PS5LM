#!/bin/bash
# Posts the prepared #159 reply comment upstream. Reads the token from a
# temp file; never echoes it.
TOKFILE=/mnt/c/Users/skyla/AppData/Local/Temp/ps5lm-ghtok.txt
PAYLOAD=/mnt/d/AIProjects/PS5LM/comment-159-reply-payload.json
T=$(cat "$TOKFILE") || exit 1

echo '=== post reply comment to PR #159 ==='
code=$(curl -s -o /tmp/c159r-resp.json -w '%{http_code}' \
  -X POST 'https://api.github.com/repos/cobanov/PS5LM/issues/159/comments' \
  -H "Authorization: Bearer $T" \
  -H 'Accept: application/vnd.github+json' \
  -H 'User-Agent: ps5lm-tuning-campaign' \
  -H 'Content-Type: application/json' \
  --data-binary @"$PAYLOAD")
echo "http $code"
if [ "$code" = "201" ]; then
  grep -o '"html_url": *"[^"]*"' /tmp/c159r-resp.json | head -1
  grep -o '"id": *[0-9]*' /tmp/c159r-resp.json | head -1
else
  head -c 600 /tmp/c159r-resp.json
fi
rm -f /tmp/c159r-resp.json
