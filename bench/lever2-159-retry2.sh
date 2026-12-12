#!/usr/bin/env bash
# Lever-2 RETRY2 (post-crash): the first pass1 died with
#   GGML_ASSERT(tensor->data != NULL && "tensor not allocated") @ ggml-backend.cpp:572
# during the FIRST anchor save (378 MiB .seq.part left stale; boot scan skips it).
# depth-proper already PASSED pre-crash (cold 25 / hot 30.6, JSON written).
# This script re-runs the remainder: regression -> pass1 -> verified restart -> pass2 -> evidence.
set -u
cd /d/AIProjects/PS5LM
LOG=bench/lever2-159-battery.log
B="http://192.168.1.44:8888"
H="http://192.168.1.44:8081/health"

health_wait() { # $1=max polls, $2=label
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

quit_gone() {
  curl -s --noproxy '*' -G "$B/api/list" --data-urlencode "path=/data/PS5LM" \
    | python3 -c "import sys,json; d=json.load(sys.stdin); sys.exit(0 if not any(e['name']=='quit' for e in d.get('entries',[])) else 1)"
}

restart_clean() { # $1=label: quit -> wait down -> delete quit -> VERIFY gone -> launch -> health
  local label="$1" i code
  curl -s --noproxy '*' -X POST "$B/api/text/create?path=%2Fdata%2FPS5LM&name=quit" -o /dev/null
  for i in $(seq 1 60); do
    code=$(curl -s --noproxy '*' -o /dev/null -w '%{http_code}' --max-time 5 "$H" || true)
    [ "$code" != "200" ] && break
    sleep 3
  done
  echo "server down before restart ($label)"
  sleep 3
  # The app self-consumes the quit file on graceful shutdown; delete is belt-and-braces.
  curl -s --noproxy '*' -X POST "$B/api/delete?path=%2Fdata%2FPS5LM%2Fquit" -o /dev/null || true
  for i in $(seq 1 15); do quit_gone && break; sleep 2; done
  quit_gone || { echo "FATAL ($label): quit file persists"; return 1; }
  echo "quit file verified gone - launching ($label)"
  curl -s --noproxy '*' -X POST "$B/api/launch-elf" \
    -H 'Content-Type: application/x-www-form-urlencoded' \
    --data 'path=%2Fdata%2FPS5LM%2Flaunch-PPSA99575.elf' -o /dev/null
  health_wait 120 "$label"
}

syscache_show() {
  echo "syscache dir:"
  curl -s --noproxy '*' -G "$B/api/list" --data-urlencode "path=/data/PS5LM/syscache" \
    | python3 -c "import sys,json; d=json.load(sys.stdin); [print(' ', e['name'], e['size']) for e in d.get('entries',[])] or print('  (empty)')"
}

syscache_log() {
  echo "system-cache log lines:"
  curl -s --noproxy '*' --max-time 10 "$B/api/text?path=%2Fdata%2FPS5LM%2Fllama.log" \
    | grep -a -i 'system cache\|server_sys_c' | tail -5
}

{
echo ""
echo "=== LEVER-2 RETRY2 (post-crash recovery battery) $(date) ==="

echo "--- pre-check: app must be healthy (rebooted 12:26:03, pool free 0.98 GiB) ---"
health_wait 24 "pre-check" || { echo "ABORT: app not healthy"; exit 1; }

echo "=== REGRESSION lever2-159 retry $(date) ==="
node battery-159.js lever2-159 reg
syscache_show
syscache_log

echo "=== AGENT-TURN lever2-159 pass1-retry $(date) ==="
node agent-turn.js lever2-159
echo "post-pass1 health: $(curl -s --noproxy '*' -o /dev/null -w '%{http_code}' --max-time 5 "$H")"
syscache_show
syscache_log

echo "--- verified restart (anchor must persist across boots) ---"
restart_clean "restart-boot" || { echo "ABORT: restart failed"; exit 1; }
sleep 5
curl -s --noproxy '*' "$B/api/text?path=%2Fdata%2FPS5LM%2Fapp.log" -o bench/app-lever2-restart.log
grep -a "memory when ready" bench/app-lever2-restart.log | tail -1 | cut -c1-200
echo "system-cache lines at restart boot:"
grep -a -i 'system cache' bench/app-lever2-restart.log | tail -3

echo "=== AGENT-TURN lever2-159-pass2 (post-restart first conversation) $(date) ==="
node agent-turn.js lever2-159-pass2

echo "--- evidence ---"
syscache_show
curl -s --noproxy '*' "$B/api/text?path=%2Fdata%2FPS5LM%2Fllama.log" -o bench/llama-lever2-final.log
echo "system-cache lines (final llama.log):"
grep -a -i 'system cache\|server_sys_c' bench/llama-lever2-final.log | tail -10

echo "=== LEVER2-DONE $(date) ==="
} 2>&1 | tee -a "$LOG"