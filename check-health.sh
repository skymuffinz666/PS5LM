#!/usr/bin/env bash
set -u
code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 'http://192.168.1.44:8081/health')
echo "health=$code"
echo "--- llama.log tail ---"
curl -s --max-time 8 -G 'http://192.168.1.44:8888/api/text' --data-urlencode 'path=/data/PS5LM/llama.log' 2>/dev/null | tail -3
echo "--- app.log tail ---"
curl -s --max-time 8 -G 'http://192.168.1.44:8888/api/text' --data-urlencode 'path=/data/PS5LM/app.log' 2>/dev/null | tail -3
