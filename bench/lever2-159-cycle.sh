#!/usr/bin/env bash
# Lever-2 cycle: deploy #159-head eboot (90618c75) + syscache args, run the gate
# battery, then restart-only and measure the post-restart first-conversation
# disk-restore win (the actual #159 feature). Evidence capture at the end.
set -u
cd /d/AIProjects/PS5LM
LOG=bench/lever2-159-battery.log
B="http://192.168.1.44:8888"
H="http://192.168.1.44:8081/health"
EB=D:/AIProjects/PS5LM/deploy-159-r2/eboot.bin
EXPECT_SHA=90618c75745351dccd08eabac4fb3d343873c4e0733f2f0e03dd88c650c270a1
EXPECT_SIZE=108959536

health_wait() { # $1=max polls, $2=label; returns 0 on 200
  local i code
  for i in $(seq 1 "$1"); do
    sleep 5
    code=$(curl -s --noproxy '*' -o /dev/null -w '%{http_code}' --max-time 5 "$H" || true)
    [ "$code" = "200" ] && { echo "healthy after ~$((i*5))s ($2)"; return 0; }
  done
  echo "HEALTH FAIL ($2): last code=$code - capturing logs"
  curl -s --noproxy '*' "$B/api/text?path=%2Fdata%2FPS5LM%2Fapp.log" -o "bench/lever2-crash-app-$2.log"
  curl -s --noproxy '*' "$B/api/text?path=%2Fdata%2FPS5LM%2Fllama.log" -o "bench/lever2-crash-llama-$2.log"
  return 1
}

{
echo ""
echo "=== LEVER-2: #159-head sys-cache deploy + battery $(date) ==="

echo "--- local artifact check ---"
LSHA=$(sha256sum "$EB" | cut -d' ' -f1)
LSIZE=$(stat -c %s "$EB")
echo "local: $LSHA $LSIZE (expect $EXPECT_SHA $EXPECT_SIZE)"
[ "$LSHA" = "$EXPECT_SHA" ] || { echo "ABORT: sha mismatch"; exit 1; }
[ "$LSIZE" = "$EXPECT_SIZE" ] || { echo "ABORT: size mismatch"; exit 1; }

echo "--- phase 1: quit ---"
curl -s --noproxy '*' -X POST "$B/api/text/create?path=%2Fdata%2FPS5LM&name=quit" -o /dev/null
code=200
for i in $(seq 1 60); do
  code=$(curl -s --noproxy '*' -o /dev/null -w '%{http_code}' --max-time 5 "$H" || true)
  [ "$code" != "200" ] && break
  sleep 3
done
echo "server down (last code=$code)"
sleep 3

echo "--- phase 2: upload eboot (overwrite=1) ---"
PREP=$(curl -s --noproxy '*' -X POST "$B/api/upload/prepare" \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  --data "path=%2Fdata%2Fhomebrew%2FPPSA99575&src=eboot.bin&total=$EXPECT_SIZE&count=1&rels=eboot.bin&sizes=$EXPECT_SIZE&overwrite=1")
echo "prepare: $PREP"
TASK=$(echo "$PREP" | python3 -c "import sys,json; print(json.load(sys.stdin)['task_id'])")
curl -s --noproxy '*' --max-time 1800 -X POST "$B/api/upload-file" \
  -H 'Content-Type: application/octet-stream' -H "X-WFM-Task-ID: $TASK" \
  -H 'X-WFM-Path: %2Fdata%2Fhomebrew%2FPPSA99575' -H 'X-WFM-Rel: eboot.bin' \
  -H "X-WFM-Size: $EXPECT_SIZE" -H 'X-WFM-Overwrite: 1' \
  --upload-file "$EB" -o bench/upload-resp.txt -w 'upload http %{http_code}\n'
cat bench/upload-resp.txt; echo
curl -s --noproxy '*' -X POST "$B/api/upload/finish?task_id=$TASK" -o /dev/null
RSIZE=$(curl -s --noproxy '*' -G "$B/api/list" --data-urlencode "path=/data/homebrew/PPSA99575" | python3 -c "import sys,json; d=json.load(sys.stdin); e=[x for x in d.get('entries',[]) if x['name']=='eboot.bin']; print(e[0]['size'] if e else 'NOT FOUND')")
echo "remote eboot size: $RSIZE (expect $EXPECT_SIZE)"
[ "$RSIZE" = "$EXPECT_SIZE" ] || { echo "ABORT: remote size mismatch"; exit 1; }

echo "--- phase 3: args push (syscache) + restart via runb-push ---"
node runb-push.js --file=qwen4-app-args.ub512-syscache.txt
health_wait 120 "deploy-boot" || { echo "ABORT: boot failed"; exit 1; }
sleep 5

echo "--- phase 4: boot log + sys-cache verification ---"
curl -s --noproxy '*' "$B/api/text?path=%2Fdata%2FPS5LM%2Fapp.log" -o bench/app-lever2-boot.log
grep -a "memory when ready" bench/app-lever2-boot.log | tail -1 | cut -c1-220
echo "sys-cache dir contents (pre-battery):"
curl -s --noproxy '*' -G "$B/api/list" --data-urlencode "path=/data/PS5LM/syscache" | head -c 400; echo

echo "=== WARMUP $(date) ==="
node warmup.js

echo "=== DEPTH-PROPER lever2-159 $(date) ==="
node depth-proper.js lever2-159

echo "=== AGENT-TURN lever2-159 pass1 $(date) ==="
node agent-turn.js lever2-159

echo "=== REGRESSION lever2-159 $(date) ==="
node battery-159.js lever2-159 reg

echo "--- phase 5: restart-only (anchor persists across restart) ---"
node runb-push.js --restart-only
health_wait 120 "restart-boot" || { echo "ABORT: restart boot failed"; exit 1; }
sleep 5
curl -s --noproxy '*' "$B/api/text?path=%2Fdata%2FPS5LM%2Fapp.log" -o bench/app-lever2-restart.log
grep -a "memory when ready" bench/app-lever2-restart.log | tail -1 | cut -c1-220

echo "=== AGENT-TURN lever2-159 pass2 (post-restart first conversation) $(date) ==="
node agent-turn.js lever2-159-pass2

echo "--- phase 6: evidence ---"
echo "syscache dir contents (post):"
curl -s --noproxy '*' -G "$B/api/list" --data-urlencode "path=/data/PS5LM/syscache" | head -c 800; echo
echo "system-cache log lines (restart boot):"
grep -a -i "sys-cache\|system cache\|anchor" bench/app-lever2-restart.log | tail -10 | cut -c1-200
curl -s --noproxy '*' "$B/api/text?path=%2Fdata%2FPS5LM%2Fllama.log" -o bench/llama-lever2-final.log
echo "system-cache lines in llama.log (tail):"
grep -a -i "sys-cache\|system cache\|anchor" bench/llama-lever2-final.log | tail -10 | cut -c1-200

echo "=== LEVER2-DONE $(date) ==="
} 2>&1 | tee -a "$LOG"