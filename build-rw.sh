#!/usr/bin/env bash
# Incremental app build for the scoped-readback-wait trial (clean ISO tree + change).
set -euo pipefail
export PATH=/usr/lib/llvm-19/bin:$PATH
export LLVM_CONFIG=/usr/bin/llvm-config-19
export PS5_VULKAN_ROOT="$HOME/PS5LM/.deps/native-ci-src/PS5_Vulkan"
export BUILD_JOBS=12
cd "$HOME/PS5LM"
echo "=== build start: $(date -u) ==="
bash scripts/build-app.sh
echo "=== build end: $(date -u) rc=$? ==="