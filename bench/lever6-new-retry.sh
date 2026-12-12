#!/usr/bin/env bash
# lever6-new battery retry: clean restart of the candidate eboot (99797054),
# then the full battery (warmup -> depth-proper -> agent-turn -> regression).
# The 11:13 attempt died mid-depth-proper (task 207 cancelled at 95% prefill).
set -u
cd /d/AIProjects/PS5LM
LOG=bench/lever6-new-battery.log
B="http://192.168.1.44:8888"
H="http://192.168.1.44:8081/health"

{
echo ""
echo "=== RETRY: clean restart + full battery $(date) ==="

echo "--- remote eboot size check (expect 108960240 = candidate) ---"
curl -s --noproxy '*' -G "$B/api/list" --data-urlencode "path=/data/homebrew/PPSA99575" | python3 -c "import sys,json; d=json.load(sys.stdin); e=[x for x in d.get('entries',[]) if x['name']=='eboot.bin']; print(e[0]['size'] if e else 'NOT FOUND')"

echo "--- phase 1: quit ---"
curl -s --noproxy '*' -X POST "$B/api/text/create?path=%2Fdata%2FPS5LM&name=quit" -o /dev/null
code=200
for i in $(seq 1 60); do
  code=$(curl -s --noproxy '*' -o /dev/null -w '%{http_code}' --max-time 5 "$H" || true)
  [ "$code" != "200" ] && break
  sleep 3
done
echo "server down (last code=$code)"

echo "--- phase 3: launch-elf ---"
curl -s --noproxy '*' -X POST "$B/api/launch-elf" -H 'Content-Type: application/x-www-form-urlencoded' --data 'path=%2Fdata%2FPS5LM%2Flaunch-PPSA99575.elf' -o /dev/null
code=000
for i in $(seq 1 96); do
  sleep 5
  code=$(curl -s --noproxy '*' -o /dev/null -w '%{http_code}' --max-time 5 "$H" || true)
  [ "$code" = "200" ] && break
done
echo "server healthy (code=$code) after restart"
sleep 5

echo "--- boot log capture ---"
curl -s --noproxy '*' "$B/api/text?path=%2Fdata%2FPS5LM%2Fapp.log" -o bench/app-lever6-new-boot.log
grep -a "memory when ready" bench/app-lever6-new-boot.log | tail -1 | cut -c1-220

echo "=== WARMUP $(date) ==="
node warmup.js

echo "=== DEPTH-PROPER lever6-new-retry $(date) ==="
node depth-proper.js lever6-new-retry

echo "=== AGENT-TURN lever6-new-retry $(date) ==="
node agent-turn.js lever6-new-retry

echo "=== REGRESSION $(date) ==="
node battery-159.js lever6-new-retry reg

echo "=== BATTERY-DONE $(date) ==="
} >> "$LOG" 2>&1
