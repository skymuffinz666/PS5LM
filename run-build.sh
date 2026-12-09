#!/usr/bin/env bash
# Run the CI-proven full native title build (scripts/test-native-build.sh)
# with the same LLVM-19 toolchain the upstream CI workflow uses.
set -euo pipefail
export PATH=/usr/lib/llvm-19/bin:$PATH
export LLVM_CONFIG=/usr/bin/llvm-config-19
export BUILD_JOBS="${BUILD_JOBS:-12}"
cd "$HOME/PS5LM"
echo "=== toolchain ==="
clang --version | head -1
llvm-config --version
meson --version
cmake --version | head -1
ninja --version
glslangValidator --version 2>&1 | head -1
glslc --version | head -1
echo "=== build start: $(date -u) ==="
scripts/test-native-build.sh
echo "=== build end: $(date -u) ==="
