#!/usr/bin/env bash
# Lever-2 RECOVERY: deploy phases already done (eboot 90618c75 + syscache args on
# console, quit file gone, app down). Clean-launch, run the gate battery, then a
# quit-file-VERIFIED restart for the pass2 post-restart restore measurement.
set -u
cd /d/AIProjects/PS5LM
LOG=bench/lever2-159-battery.log
B="http://192.168.1.44:8888"
H="http://192.168.1.44:8081/health"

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

quit_gone() { # returns 0 if /data/PS5LM/quit is absent
  curl -s --noproxy '*' -G "$B/api/list" --data-urlencode "path=/data/PS5LM" \
    | python3 -c "import sys,json; d=json.load(sys.stdin); sys.exit(0 if not any(e['name']=='quit' for e in d.get('entries',[])) else 1)"
}

restart_clean() { # $1=label: quit -> wait down -> DELETE quit -> VERIFY gone -> launch -> health
  local label="$1" i code
  curl -s --noproxy '*' -X POST "$B/api/text/create?path=%2Fdata%2FPS5LM&name=quit" -o /dev/null
  for i in $(seq 1 60); do
    code=$(curl -s --noproxy '*' -o /dev/null -w '%{http_code}' --max-time 5 "$H" || true)
    [ "$code" != "200" ] && break
    sleep 3
  done
  echo "server down before restart ($label)"
  sleep 2
  curl -s --noproxy '*' -X POST "$B/api/delete?path=%2Fdata%2FPS5LM%2Fquit" -o /dev/null
  for i in $(seq 1 10); do quit_gone && break; sleep 1; done
  quit_gone || { echo "FATAL ($label): quit file persists after delete"; return 1; }
  echo "quit file verified gone - launching ($label)"
  curl -s --noproxy '*' -X POST "$B/api/launch-elf" \
    -H 'Content-Type: application/x-www-form-urlencoded' \
    --data 'path=%2Fdata%2FPS5LM%2Flaunch-PPSA99575.elf' -o /dev/null
  health_wait 120 "$label"
}

{
echo ""
echo "=== LEVER-2 RECOVERY: clean launch + battery $(date) ==="

echo "--- state check: quit file must be gone before launch ---"
quit_gone && echo "quit file: ABSENT (clean)" || { echo "FATAL: quit file present"; exit 1; }

echo "--- clean launch (deploy already done: eboot 90618c75 + syscache args) ---"
curl -s --noproxy '*' -X POST "$B/api/launch-elf" \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  --data 'path=%2Fdata%2FPS5LM%2Flaunch-PPSA99575.elf' -o /dev/null
health_wait 120 "recovery-boot" || { echo "ABORT: boot failed"; exit 1; }
sleep 5

echo "--- boot log + sys-cache verification ---"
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

echo "--- verified restart (anchor persists across restart) ---"
restart_clean "restart-boot" || { echo "ABORT: restart failed"; exit 1; }
sleep 5
curl -s --noproxy '*' "$B/api/text?path=%2Fdata%2FPS5LM%2Fapp.log" -o bench/app-lever2-restart.log
grep -a "memory when ready" bench/app-lever2-restart.log | tail -1 | cut -c1-220

echo "=== AGENT-TURN lever2-159 pass2 (post-restart first conversation) $(date) ==="
node agent-turn.js lever2-159-pass2

echo "--- evidence ---"
echo "syscache dir contents (post):"
curl -s --noproxy '*' -G "$B/api/list" --data-urlencode "path=/data/PS5LM/syscache" | head -c 800; echo
echo "system-cache log lines (restart boot):"
grep -a -i "sys-cache\|system cache\|anchor" bench/app-lever2-restart.log | tail -10 | cut -c1-200
curl -s --noproxy '*' "$B/api/text?path=%2Fdata%2FPS5LM%2Fllama.log" -o bench/llama-lever2-final.log
echo "system-cache lines in llama.log (tail):"
grep -a -i "sys-cache\|system cache\|anchor" bench/llama-lever2-final.log | tail -10 | cut -c1-200

echo "=== LEVER2-DONE $(date) ==="
} 2>&1 | tee -a "$LOG"