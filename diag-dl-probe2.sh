#!/usr/bin/env bash
set -uo pipefail
MGR='http://192.168.1.44:8888'
P='/data/PS5LM/scratch/moe-trace.bin'
echo "=== POST /api/download JSON body ==="
curl -s --noproxy '*' --max-time 10 -X POST "$MGR/api/download" -H 'Content-Type: application/json' -d "{\"path\":\"$P\"}" -o /tmp/dlj.bin -w '%{http_code} %{size_download}\n'
head -c 200 /tmp/dlj.bin; echo
echo "=== POST /api/upload (exists?) ==="
curl -s --noproxy '*' --max-time 8 -X POST "$MGR/api/upload" -o /tmp/upl.bin -w '%{http_code}\n'
head -c 150 /tmp/upl.bin; echo
echo "=== GET /api/read ? ==="
for ep in read file cat open; do
  c=$(curl -s --noproxy '*' --max-time 6 -G "$MGR/api/$ep" --data-urlencode "path=$P" -o /tmp/rv.bin -w '%{http_code}')
  echo "api/$ep -> $c $(head -c 100 /tmp/rv.bin | tr '\n' ' ')"
done
