#!/usr/bin/env bash
set -euo pipefail
export PATH=/usr/lib/llvm-19/bin:$PATH
export LLVM_CONFIG=/usr/bin/llvm-config-19
export PS5_VULKAN_ROOT="$HOME/PS5LM/.deps/native-ci-src/PS5_Vulkan"
export BUILD_JOBS=12
cd "$HOME/PS5LM"
echo "=== k5 (IQ2_XXS matvec direct-grid, no shmem copy) build start: $(date -u) ==="
bash scripts/build-app.sh
rc=$?
echo "=== k5 build end: $(date -u) rc=$rc ==="
exit $rc
