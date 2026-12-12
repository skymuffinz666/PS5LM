#!/usr/bin/env bash
set -uo pipefail
REPO=/home/skylar/PS5LM/third_party/llama.cpp

echo "=== 1. LOG_LEVEL_* enum values ==="
grep -rn 'LOG_LEVEL_DEBUG\|LOG_LEVEL_TRACE\|LOG_LEVEL_WARN\|LOG_LEVEL_ERROR\|LOG_LEVEL_OUTPUT\|LOG_DEFAULT_LLAMA\|LOG_DEFAULT_DEBUG' "$REPO/common/log.h" "$REPO/common/"*.h 2>/dev/null | grep -i 'define\|enum\|=' | head -12

echo
echo "=== 2. -lv / verbosity -> thold mapping ==="
grep -rn 'common_log_set_verbosity_thold\|verbosity' "$REPO/common/arg.cpp" | head -8

echo
echo "=== 3. who calls common_get_device_memory_data (fit) and when ==="
grep -rn 'common_get_device_memory_data\|params_fit\|fit_impl' "$REPO/common/fit.cpp" "$REPO/common/common.cpp" "$REPO/tools/server"/*.cpp 2>/dev/null | grep -v '^.*fit.cpp:.*static std::vector' | head -12

echo
echo "=== 4. --fit parameter: values and gating ==="
grep -rn '"--fit"\|fit_mode\|LLAMA_FIT' "$REPO/common/arg.cpp" "$REPO/common/common.h" 2>/dev/null | head -10

echo
echo "=== 5. does the server call fit at all? (server main flow) ==="
grep -rn 'fit' "$REPO/tools/server/server.cpp" 2>/dev/null | head -8; ls "$REPO/tools/server/" 2>/dev/null | head
