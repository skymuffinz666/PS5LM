#!/usr/bin/env bash
# Roll back from #159 build (deterministic anchor-save crash) to prod 680d46f2 + prod args.
# Current state: llama-server DEAD (assert crash), wrapper(:8888) degraded, quit file present,
# syscache args live, 378 MiB stale .seq.part. Self-heal cycle handles the quit file.
set -u
cd /d/AIProjects/PS5LM
LOG=bench/lever2-rollback.log
B="http://192.168.1.44:8888"
H="http://192.168.1.44:8081/health"
EB=D:/AIProjects/PS5LM/deploy-lever6/eboot-prod-680d46f2.bin
EXPECT_SHA=680d46f292cdd46b9da9e0436f18b083c4d3d1b5eb4e7c401cf26dc5911a7066
EXPECT_SIZE=108958640
ARGS=qwen4-app-args.ub512.txt

quit_present() {
  curl -s --noproxy '*' --max-time 5 -G "$B/api/list" --data-urlencode "path=/data/PS5LM" \
    | python3 -c "import sys,json; d=json.load(sys.stdin); sys.exit(0 if any(e['name']=='quit' for e in d.get('entries',[])) else 1)" 2>/dev/null
}

{
echo ""
echo "=== ROLLBACK lever2 -> prod 680d46f2 + prod args $(date) ==="

echo "--- phase 1: local artifact check ---"
LSHA=$(sha256sum "$EB" | cut -d' ' -f1)
LSIZE=$(stat -c %s "$EB")
echo "local sha256: $LSHA"
[ "$LSHA" = "$EXPECT_SHA" ] || { echo "ABORT: sha mismatch"; exit 1; }
[ "$LSIZE" = "$EXPECT_SIZE" ] || { echo "ABORT: size mismatch"; exit 1; }
echo "artifact OK; args file: $ARGS"
grep -q 'sys-cache' "$ARGS" && { echo "ABORT: args file still has sys-cache"; exit 1; }

echo "--- phase 2: confirm server down (crashed) ---"
code=$(curl -s --noproxy '*' -o /dev/null -w '%{http_code}' --max-time 5 "$H" || true)
echo "health: $code (expect non-200)"

echo "--- phase 3: upload prod eboot (overwrite=1) ---"
PREP=$(curl -s --noproxy '*' -X POST "$B/api/upload/prepare" \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  --data "path=%2Fdata%2Fhomebrew%2FPPSA99575&src=eboot.bin&total=$EXPECT_SIZE&count=1&rels=eboot.bin&sizes=$EXPECT_SIZE&overwrite=1")
echo "prepare: $PREP"
TASK=$(echo "$PREP" | python3 -c "import sys,json; print(json.load(sys.stdin)['task_id'])")
curl -s --noproxy '*' --max-time 1800 -X POST "$B/api/upload-file" \
  -H 'Content-Type: application/octet-stream' \
  -H "X-WFM-Task-ID: $TASK" \
  -H 'X-WFM-Path: %2Fdata%2Fhomebrew%2FPPSA99575' \
  -H 'X-WFM-Rel: eboot.bin' \
  -H "X-WFM-Size: $EXPECT_SIZE" \
  -H 'X-WFM-Overwrite: 1' \
  --upload-file "$EB" -o bench/upload-resp.txt -w 'upload http %{http_code}\n'
cat bench/upload-resp.txt; echo
curl -s --noproxy '*' -X POST "$B/api/upload/finish?task_id=$TASK" -o /dev/null
RSIZE=$(curl -s --noproxy '*' -G "$B/api/list" --data-urlencode "path=/data/homebrew/PPSA99575" | python3 -c "import sys,json; d=json.load(sys.stdin); e=[x for x in d.get('entries',[]) if x['name']=='eboot.bin']; print(e[0]['size'] if e else 'NOT FOUND')")
echo "remote eboot size: $RSIZE (expect $EXPECT_SIZE)"
[ "$RSIZE" = "$EXPECT_SIZE" ] || { echo "ABORT: remote size mismatch"; exit 1; }

echo "--- phase 4: restore prod args (text/save with version) ---"
VER=$(curl -s --noproxy '*' -D - -o /dev/null "$B/api/text?path=%2Fdata%2FPS5LM%2Fapp-args.txt" | grep -i 'x-text-version' | tr -d '\r' | awk '{print $2}')
echo "current args version: $VER"
curl -s --noproxy '*' -X POST "$B/api/text/save?path=%2Fdata%2FPS5LM%2Fapp-args.txt&version=$VER" \
  -H 'Content-Type: text/plain; charset=utf-8' --data-binary @"$ARGS" -w ' [http %{http_code}]\n'
echo "args restored; verify live content has no sys-cache:"
curl -s --noproxy '*' "$B/api/text?path=%2Fdata%2FPS5LM%2Fapp-args.txt" | grep -c 'sys-cache' || echo "0 (clean)"

echo "--- phase 5: quit file cleanup ---"
if quit_present; then
  echo "quit present - trying delete API"
  curl -s --noproxy '*' -X POST "$B/api/delete?path=%2Fdata%2FPS5LM%2Fquit" -w ' [http %{http_code}]\n'
  sleep 2
  if quit_present; then
    echo "delete failed - self-heal cycle: launch consumes quit then dies"
    curl -s --noproxy '*' -X POST "$B/api/launch-elf" -H 'Content-Type: application/x-www-form-urlencoded' --data 'path=%2Fdata%2FPS5LM%2Flaunch-PPSA99575.elf' -o /dev/null
    sleep 100
    if quit_present; then echo "ABORT: quit persists after self-heal launch"; exit 1; fi
    echo "quit consumed - launching for real"
  fi
else
  echo "quit already absent"
fi

echo "--- phase 6: launch + health ---"
curl -s --noproxy '*' -X POST "$B/api/launch-elf" -H 'Content-Type: application/x-www-form-urlencoded' --data 'path=%2Fdata%2FPS5LM%2Flaunch-PPSA99575.elf' -o /dev/null
code=000
for i in $(seq 1 96); do
  sleep 5
  code=$(curl -s --noproxy '*' -o /dev/null -w '%{http_code}' --max-time 5 "$H" || true)
  [ "$code" = "200" ] && break
done
echo "server healthy (code=$code) after restart"
[ "$code" = "200" ] || { echo "ABORT: not healthy"; exit 1; }
sleep 5

echo "--- phase 7: verify prod state ---"
curl -s --noproxy '*' "$B/api/text?path=%2Fdata%2FPS5LM%2Fapp.log" -o bench/app-rollback-prod.log
echo "boot arg check (sys-cache must be absent):"
grep -a -o '\-\-sys-cache-dir' bench/app-rollback-prod.log | tail -1 || echo "no sys-cache in boot log (GOOD)"
grep -a "memory when ready" bench/app-rollback-prod.log | tail -1 | cut -c1-200
echo "build info:"
curl -s --noproxy '*' --max-time 10 http://192.168.1.44:8081/props | python3 -c "import sys,json; p=json.load(sys.stdin); print('build_info:', p.get('build_info')); print('n_ctx:', (p.get('default_generation_settings') or {}).get('n_ctx') or p.get('n_ctx'))" 2>/dev/null || echo "props parse failed"

echo "--- phase 8: smoke ---"
printf '%s' '{"messages":[{"role":"user","content":"Reply with exactly: ready"}],"max_tokens":8,"temperature":0,"chat_template_kwargs":{"enable_thinking":false}}' > bench/smoke-body.json
curl -s --noproxy '*' --max-time 180 http://192.168.1.44:8081/v1/chat/completions -H 'Content-Type: application/json' --data @bench/smoke-body.json | head -c 300; echo

echo "--- phase 9: cleanup stale syscache (non-fatal) ---"
curl -s --noproxy '*' -X POST "$B/api/delete?path=%2Fdata%2FPS5LM%2Fsyscache%2Fsys_fb30173233e0d181_199965f3892f53fe.seq.part" -w ' [http %{http_code}]\n' || true

echo "=== ROLLBACK-DONE $(date) ==="
} 2>&1 | tee -a "$LOG"