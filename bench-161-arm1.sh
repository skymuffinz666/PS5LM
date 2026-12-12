#!/usr/bin/env bash
# bench-161-arm1.sh — #161 QSA NVMe KV battery, arm 1 (ADOPT-CANDIDATE (engine ON, prod args)).
#
# MANDATORY: --sys-cache-mib -1 (save OFF) lives in the args variant
# qwen4-app-args.161-arm1.txt. The #159 anchor-save crash
# (GGML_ASSERT tensor->data!=NULL @ ggml-backend.cpp:572, deterministic at 378.0 MiB)
# PERSISTS in the #161 build — the engine patch does not touch
# llama_memory_hybrid_idx::state_write (:534); its skip_kv_alloc guard is attention-side
# (llama_kv_cache::state_write), a different function. Any arm deliberately run with save
# ON is expected to crash at 378 MiB — that is the known #159 crash, NOT a new #161
# failure; do not re-diagnose it. Arm 1 runs --sys-cache-mib -1 so it will NOT crash.
# See upstream-watch.md "W2 amendment (Bob)".
set -euo pipefail
cd "$(dirname "$0")"

ARM=arm1
ROLE="ADOPT-CANDIDATE (engine ON, prod args)"
ARGS_FILE="qwen4-app-args.161-arm1.txt"
ENV_FILE="qwen4-env.161-arm1.txt"
BASE="http://192.168.1.44:8888"
API="http://192.168.1.44:8081"

echo "=== $ARM ($ROLE): push args $ARGS_FILE ==="
powershell.exe -NoProfile -ExecutionPolicy Bypass -File push-args.ps1 -LocalFile "$ARGS_FILE"

echo "=== $ARM: push env $ENV_FILE ==="
powershell.exe -NoProfile -ExecutionPolicy Bypass -File push-env.ps1 -LocalFile "$ENV_FILE" >/dev/null && echo "env pushed" || echo "env push FAILED"

echo "=== $ARM: relaunch (quit -> launch-elf -> health) ==="
if curl -sf "$API/health" >/dev/null 2>&1; then
  curl -sf -X POST "$BASE/api/text/create?path=/data/PS5LM&name=quit" >/dev/null 2>&1 || true
  for i in $(seq 1 30); do curl -sf "$API/health" >/dev/null 2>&1 || break; sleep 2; done
fi
curl -sf -X POST "$BASE/api/launch-elf" --data 'path=%2Fdata%2FPS5LM%2Flaunch-PPSA99575.elf' >/dev/null
for i in $(seq 1 90); do curl -sf "$API/health" >/dev/null 2>&1 && break; sleep 2; done
curl -sf "$API/health" >/dev/null || { echo "$ARM: server did not become healthy"; exit 1; }
echo "$ARM: server healthy"

echo "=== $ARM: bench ==="
node bench-161.js "$ARM" "$ROLE"
echo "=== $ARM done -> bench/battery-161-$ARM.json ==="
