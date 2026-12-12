#!/usr/bin/env bash
set -uo pipefail
REPO=/home/skylar/PS5LM/third_party/llama.cpp
APP=/home/skylar/PS5LM/ps5

echo "=== 1. llama_log_callback_default (what happens if callback unset) ==="
sed -n '83,110p' "$REPO/src/llama-impl.cpp"

echo
echo "=== 2. who calls llama_log_set / ggml_log_set ==="
grep -rn 'llama_log_set\|ggml_log_set' "$REPO/src/" "$REPO/common/" "$REPO/tools/" "$APP/app/" 2>/dev/null | grep -v 'void llama_log_set\|void ggml_log_set\|LLAMA_LOG_SET\|//' | head -15

echo
echo "=== 3. who calls common_log_pause / resume / set_file / set_stdo ==="
grep -rn 'common_log_pause\|common_log_resume\|common_log_set_file\|common_log_set_stdo' "$REPO/common/" "$REPO/tools/" "$APP/app/" 2>/dev/null | grep -v 'common/log.cpp' | head -15

echo
echo "=== 4. does the app link common/log.cpp or call common_log_*? ==="
grep -rn 'common_log' "$APP/app/"*.cpp "$APP/app/"*.hpp 2>/dev/null | head -8

echo
echo "=== 5. log sink: what does it capture (stdout/stderr dup?) ==="
grep -rn 'dup2\|freopen\|stderr\|stdout' "$APP/app/log_sink.hpp" "$APP/app/log_sink.cpp" 2>/dev/null | head -12
ls "$APP/app/" | grep -i log
