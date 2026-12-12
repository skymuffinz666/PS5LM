#!/usr/bin/env bash
set -uo pipefail
MGR='http://192.168.1.44:8888'
API='http://192.168.1.44:8081'
echo "=== 1. endpoints probe ==="
for ep in /health /metrics /props /v1/models /stats /debug; do
  code=$(curl -s --noproxy '*' -o /tmp/ep.out -w '%{http_code}' --max-time 6 "$API$ep" 2>/dev/null)
  echo "--- $ep -> $code ($(wc -c < /tmp/ep.out 2>/dev/null) bytes)"
  if [ "$code" = "200" ]; then head -c 600 /tmp/ep.out; echo; fi
done
echo
echo "=== 2. app.log line-type census (whole log) ==="
curl -s --noproxy '*' --max-time 25 -G "$MGR/api/text" --data-urlencode 'path=/data/PS5LM/app.log' -o /tmp/applog.txt 2>/dev/null
echo "size: $(wc -c < /tmp/applog.txt) bytes, $(wc -l < /tmp/applog.txt) lines"
echo "--- per-request / timing-ish lines ---"
grep -anE "prompt eval|eval time|ttft|first token|prefill|prompt_ms|timings|prompt_n|cache_n|tokens per second" /tmp/applog.txt | tail -20
echo "--- moe / expert / stream / cache lines ---"
grep -anE "moe|expert|stream|lookup|table" /tmp/applog.txt | grep -avE "ps5-gallium|ps5-egl" | tail -25
echo "--- fence / submit / wait lines ---"
grep -anE "fence|submit|wait|inflight" /tmp/applog.txt | tail -15
echo "--- ps5 driver phase lines (distinct phase= values) ---"
grep -aoE "phase=[0-9]+" /tmp/applog.txt | sort | uniq -c | sort -rn | head
echo "--- memory lines ---"
grep -an "memory " /tmp/applog.txt | tail -5
echo
echo "=== 3. last 25 app.log lines ==="
tail -25 /tmp/applog.txt
