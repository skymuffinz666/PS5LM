#!/usr/bin/env bash
# Roll back the console from lever6-new (99797054, flat) to prod 680d46f2.
# Lever-6 verdict: no win (decode flat, prefill -2.5%, TTFT +2.5..5.4%, regression passed).
set -u
cd /d/AIProjects/PS5LM
LOG=bench/lever6-rollback.log
B="http://192.168.1.44:8888"
H="http://192.168.1.44:8081/health"
EB=D:/AIProjects/PS5LM/deploy-lever6/eboot-prod-680d46f2.bin
EXPECT_SHA=680d46f292cdd46b9da9e0436f18b083c4d3d1b5eb4e7c401cf26dc5911a7066
EXPECT_SIZE=108958640

{
echo "=== ROLLBACK to prod 680d46f2 $(date) ==="

echo "--- local artifact check ---"
LSHA=$(sha256sum "$EB" | cut -d' ' -f1)
LSIZE=$(stat -c %s "$EB")
echo "local sha256: $LSHA (expect $EXPECT_SHA)"
echo "local size:   $LSIZE (expect $EXPECT_SIZE)"
[ "$LSHA" = "$EXPECT_SHA" ] || { echo "ABORT: sha mismatch"; exit 1; }
[ "$LSIZE" = "$EXPECT_SIZE" ] || { echo "ABORT: size mismatch"; exit 1; }

echo "--- upload eboot.bin (overwrite) ---"
PREP=$(curl -s --noproxy '*' -X POST "$B/api/upload/prepare" \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  --data "path=%2Fdata%2Fhomebrew%2FPPSA99575&src=eboot.bin&total=$EXPECT_SIZE&count=1&rels=eboot.bin&sizes=$EXPECT_SIZE&overwrite=true")
echo "prepare: $PREP"
TASK=$(echo "$PREP" | python3 -c "import sys,json; print(json.load(sys.stdin)['task_id'])")
curl -s --noproxy '*' --fail --max-time 1800 -X POST "$B/api/upload-file" \
  -H 'Content-Type: application/octet-stream' \
  -H "X-WFM-Task-ID: $TASK" \
  -H 'X-WFM-Path: %2Fdata%2Fhomebrew%2FPPSA99575' \
  -H 'X-WFM-Rel: eboot.bin' \
  -H "X-WFM-Size: $EXPECT_SIZE" \
  -H 'X-WFM-Overwrite: true' \
  --upload-file "$EB" -o /dev/null -w 'upload http %{http_code}\n'
curl -s --noproxy '*' -X POST "$B/api/upload/finish?task_id=$TASK" -o /dev/null
echo "finish sent"

echo "--- remote size check (expect $EXPECT_SIZE) ---"
RSIZE=$(curl -s --noproxy '*' -G "$B/api/list" --data-urlencode "path=/data/homebrew/PPSA99575" | python3 -c "import sys,json; d=json.load(sys.stdin); e=[x for x in d.get('entries',[]) if x['name']=='eboot.bin']; print(e[0]['size'] if e else 'NOT FOUND')")
echo "remote eboot size: $RSIZE"
[ "$RSIZE" = "$EXPECT_SIZE" ] || { echo "ABORT: remote size mismatch"; exit 1; }

echo "--- quit ---"
curl -s --noproxy '*' -X POST "$B/api/text/create?path=%2Fdata%2FPS5LM&name=quit" -o /dev/null
code=200
for i in $(seq 1 60); do
  code=$(curl -s --noproxy '*' -o /dev/null -w '%{http_code}' --max-time 5 "$H" || true)
  [ "$code" != "200" ] && break
  sleep 3
done
echo "server down (last code=$code)"

echo "--- launch-elf ---"
curl -s --noproxy '*' -X POST "$B/api/launch-elf" -H 'Content-Type: application/x-www-form-urlencoded' --data 'path=%2Fdata%2FPS5LM%2Flaunch-PPSA99575.elf' -o /dev/null
code=000
for i in $(seq 1 96); do
  sleep 5
  code=$(curl -s --noproxy '*' -o /dev/null -w '%{http_code}' --max-time 5 "$H" || true)
  [ "$code" = "200" ] && break
done
echo "server healthy (code=$code) after restart"
sleep 5

echo "--- boot log: memory when ready ---"
curl -s --noproxy '*' "$B/api/text?path=%2Fdata%2FPS5LM%2Fapp.log" -o bench/app-rollback-boot.log
grep -a "memory when ready" bench/app-rollback-boot.log | tail -1 | cut -c1-220

echo "=== ROLLBACK-DONE $(date) ==="
} 2>&1 | tee -a "$LOG"