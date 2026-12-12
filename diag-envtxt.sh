#!/usr/bin/env bash
set -uo pipefail
MGR='http://192.168.1.44:8888'
echo "=== current env.txt ==="
curl -s --noproxy '*' --max-time 10 -G "$MGR/api/text" --data-urlencode 'path=/data/PS5LM/env.txt'
echo
echo "=== bytes ==="
curl -s --noproxy '*' --max-time 10 -G "$MGR/api/list" --data-urlencode 'path=/data/PS5LM' | tr ',' '\n' | grep -A3 '"name":"env.txt"' | head -5
