#!/usr/bin/env bash
set -uo pipefail
MGR='http://192.168.1.44:8888'
API='http://192.168.1.44:8081'
curl -s --noproxy '*' --max-time 25 -G "$MGR/api/text" --data-urlencode 'path=/data/PS5LM/app.log' -o /tmp/applog3.txt 2>/dev/null
echo "=== lines 40..140 of app.log (boot/model-load) ==="
sed -n '40,140p' /tmp/applog3.txt
echo
echo "=== lines 140..260 ==="
sed -n '140,260p' /tmp/applog3.txt
echo
echo "=== syscache + cache dirs ==="
for d in /data/PS5LM/syscache /data/PS5LM/cache /data/PS5LM/scratch; do
  echo "--- $d ---"
  curl -s --noproxy '*' --max-time 10 -G "$MGR/api/list" --data-urlencode "path=$d" 2>/dev/null | head -c 1200
  echo
done
echo
echo "=== moe-stats2.txt ==="
curl -s --noproxy '*' --max-time 10 -G "$MGR/api/text" --data-urlencode 'path=/data/PS5LM/moe-stats2.txt' 2>/dev/null | head -40
