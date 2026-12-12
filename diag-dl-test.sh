#!/usr/bin/env bash
set -uo pipefail
MGR='http://192.168.1.44:8888'
echo "=== test POST /api/download (binary?) ==="
code=$(curl -s --noproxy '*' -o /tmp/dl-test.bin -w '%{http_code}' --max-time 15 -X POST "$MGR/api/download" -H 'Content-Type: application/x-www-form-urlencoded' --data 'path=/data/PS5LM/app-args.txt' 2>/dev/null)
echo "download app-args.txt -> HTTP $code, $(wc -c < /tmp/dl-test.bin) bytes"
head -c 200 /tmp/dl-test.bin; echo
echo "=== test GET /api/download ==="
code2=$(curl -s --noproxy '*' -o /tmp/dl-test2.bin -w '%{http_code}' --max-time 15 -G "$MGR/api/download" --data-urlencode 'path=/data/PS5LM/app-args.txt' 2>/dev/null)
echo "GET -> HTTP $code2, $(wc -c < /tmp/dl-test2.bin) bytes"
echo "=== find manager source (invalid_utf8 / launch-elf) ==="
grep -rln 'invalid_utf8\|launch-elf' /home/skylar/PS5LM/ps5 /home/skylar/PS5LM/src 2>/dev/null | head -5
