#!/usr/bin/env bash
set -u
base=http://192.168.1.44:8888
# No quit file exists now (consumed by the instance that quit). Launch fresh.
echo "pre-launch quit-file check:"
curl -s --max-time 8 -G "$base/api/list" --data-urlencode 'path=/data/PS5LM' 2>/dev/null | tr ',' '\n' | grep -ai 'quit' || echo "  (none - good)"
echo "launch-elf..."
curl -s --max-time 8 -X POST "$base/api/launch-elf" -H 'Content-Type: application/x-www-form-urlencoded' --data 'path=%2Fdata%2FPS5LM%2Flaunch-PPSA99575.elf' >/dev/null
up=0
for i in $(seq 1 36); do
  sleep 10
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 'http://192.168.1.44:8081/health')
  if [ "$code" = "200" ]; then echo "UP after ~$((i*10))s"; up=1; break; fi
  # detect early quit: if app.log gained a 'quit requested' after launch, bail
  echo "wait $((i*10))s health=$code"
done
echo "up=$up"
echo "--- app.log tail ---"
curl -s --max-time 8 -G "$base/api/text" --data-urlencode 'path=/data/PS5LM/app.log' | tail -5
echo "--- llama.log tail ---"
curl -s --max-time 8 -G "$base/api/text" --data-urlencode 'path=/data/PS5LM/llama.log' | tail -3
