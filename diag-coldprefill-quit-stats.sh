#!/usr/bin/env bash
set -uo pipefail
MGR='http://192.168.1.44:8888'
API='http://192.168.1.44:8081'
echo "=== quit (triggers ~impl -> log_stats into app.log) ==="
curl -s --noproxy '*' --max-time 10 -X POST -G "$MGR/api/text/create" --data-urlencode 'path=/data/PS5LM' --data-urlencode 'name=quit' > /dev/null 2>&1
# wait for health to drop
for i in $(seq 1 40); do
  code=$(curl -s --noproxy '*' -o /dev/null -w '%{http_code}' --max-time 4 "$API/health" 2>/dev/null)
  if [ "$code" != "200" ]; then echo "health down after ${i}x2s"; break; fi
  sleep 2
done
sleep 4
echo "=== fetch app.log (destructor stats live here; do NOT launch yet) ==="
curl -s --noproxy '*' --max-time 30 -G "$MGR/api/text" --data-urlencode 'path=/data/PS5LM/app.log' -o /tmp/applog-final.txt 2>/dev/null
echo "lines: $(wc -l < /tmp/applog-final.txt)"
echo
echo "=== llama_moe_cache / APR / read-from-file lines ==="
grep -an 'llama_moe_cache\|APR\|read from file' /tmp/applog-final.txt
echo
echo "=== last 40 lines of app.log (shutdown context) ==="
tail -40 /tmp/applog-final.txt
cp /tmp/applog-final.txt /mnt/d/AIProjects/PS5LM/bench/cold-prefill-k1-session-final-applog.txt
echo "saved bench/cold-prefill-k1-session-final-applog.txt"
