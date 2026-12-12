#!/usr/bin/env bash
set -uo pipefail
echo "now UTC: $(date -u +%H:%M:%S)  (gate started 04:58:09 UTC)"
echo "--- health ---"
curl -s --noproxy '*' -o /dev/null -w 'health=%{http_code}\n' --max-time 8 http://192.168.1.44:8081/health
echo "--- llama.log tail ---"
curl -s --noproxy '*' --max-time 12 -G 'http://192.168.1.44:8888/api/text' --data-urlencode 'path=/data/PS5LM/llama.log' | tail -8
echo "--- app.log tail ---"
curl -s --noproxy '*' --max-time 12 -G 'http://192.168.1.44:8888/api/text' --data-urlencode 'path=/data/PS5LM/app.log' | tail -4
