#!/usr/bin/env bash
set -u
echo "=== health ==="
code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 'http://192.168.1.44:8081/health')
echo "health=$code"
[ "$code" = "200" ] || { echo "NOT UP - abort smoke"; exit 1; }
echo "=== props (n_ctx) ==="
curl -s --max-time 8 'http://192.168.1.44:8081/props' | head -c 400; echo
echo "=== smoke chat completion ==="
body='{"messages":[{"role":"user","content":"Reply with exactly: ready"}],"max_tokens":8,"temperature":0,"chat_template_kwargs":{"enable_thinking":false}}'
resp=$(curl -s --max-time 180 'http://192.168.1.44:8081/v1/chat/completions' -H 'Content-Type: application/json' --data "$body")
echo "$resp" | head -c 600; echo
if echo "$resp" | grep -q 'ready'; then echo "SMOKE: ready OK"; else echo "SMOKE: MISSING 'ready'"; fi
echo "=== pool free @ready (from app.log) ==="
curl -s --max-time 8 -G 'http://192.168.1.44:8888/api/text' --data-urlencode 'path=/data/PS5LM/app.log' | grep -a 'memory when ready\|pool free' | tail -2
