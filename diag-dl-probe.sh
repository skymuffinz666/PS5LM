#!/usr/bin/env bash
set -uo pipefail
MGR='http://192.168.1.44:8888'
P='/data/PS5LM/scratch/moe-trace.bin'
echo "=== GET /api/download param variants ==="
for q in "path=$P" "file=$P" "name=$P" "p=$P" "src=$P"; do
  out=$(curl -s --noproxy '*' --max-time 8 -G "$MGR/api/download" --data-urlencode "${q%%=*}=${q#*=}" -w '|%{http_code}|%{size_download}' -o /tmp/dlv.bin 2>/dev/null)
  echo "  $q -> $out $(head -c 80 /tmp/dlv.bin | tr -d '\0' | head -1)"
done
echo "=== /api/text raw/base64 param variants ==="
for q in "raw=1" "base64=1" "encoding=base64" "binary=1"; do
  out=$(curl -s --noproxy '*' --max-time 8 -G "$MGR/api/text" --data-urlencode "path=$P" --data-urlencode "$q" -w '|%{http_code}|%{size_download}' -o /tmp/tv.bin 2>/dev/null)
  echo "  $q -> $out $(head -c 100 /tmp/tv.bin | tr '\n' ' ')"
done
echo "=== PUT/POST /api/download variants ==="
out=$(curl -s --noproxy '*' --max-time 8 -X PUT "$MGR/api/download?path=$P" -w '|%{http_code}' -o /tmp/duv.bin 2>/dev/null); echo "  PUT path=$P -> $out $(head -c 80 /tmp/duv.bin)"
echo "=== manager root listing (what APIs exist?) ==="
curl -s --noproxy '*' --max-time 8 "$MGR/api" | head -c 300; echo
curl -s --noproxy '*' --max-time 8 "$MGR/help" | head -c 300; echo
