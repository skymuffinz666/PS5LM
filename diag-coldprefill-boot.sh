#!/usr/bin/env bash
set -uo pipefail
MGR='http://192.168.1.44:8888'
API='http://192.168.1.44:8081'
echo "=== 1. /data/PS5LM file list (cache artifacts?) ==="
curl -s --noproxy '*' --max-time 10 -G "$MGR/api/list" --data-urlencode 'path=/data/PS5LM' 2>/dev/null | tr ',' '\n' | grep -aiE "name|cache|moe|ckpt|sys" | head -30
echo
echo "=== 2. current app.log: boot section (first 40 lines after last boot marker) ==="
curl -s --noproxy '*' --max-time 25 -G "$MGR/api/text" --data-urlencode 'path=/data/PS5LM/app.log' -o /tmp/applog2.txt 2>/dev/null
echo "total lines: $(wc -l < /tmp/applog2.txt)"
grep -an "ps5lm-app: start\|version 0" /tmp/applog2.txt | tail -3
BOOT=$(grep -an "ps5lm-app: start" /tmp/applog2.txt | tail -1 | cut -d: -f1)
echo "--- boot line $BOOT; lines BOOT..BOOT+45 ---"
sed -n "${BOOT},$((BOOT+45))p" /tmp/applog2.txt
echo
echo "=== 3. any moe-cache load/persist lines anywhere in current log ==="
grep -anE "moe_cache|moe-cache|cache.*load|load.*cache|persist" /tmp/applog2.txt | tail -15
echo
echo "=== 4. health + metrics now ==="
echo "health=$(curl -s --noproxy '*' -o /dev/null -w '%{http_code}' --max-time 8 "$API/health")"
curl -s --noproxy '*' --max-time 10 "$API/metrics" 2>/dev/null | grep -aE "prompt_tokens_total|prompt_tokens_cached|prompt_seconds_total" | head -5
