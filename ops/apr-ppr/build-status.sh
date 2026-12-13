#!/usr/bin/env bash
set -euo pipefail
export PATH=/usr/lib/llvm-19/bin:$PATH LLVM_CONFIG=/usr/bin/llvm-config-19
export PS5_PAYLOAD_SDK="${PS5_VULKAN_ROOT:-$HOME/PS5LM/.deps/native-ci-src/PS5_Vulkan}/.deps/native/ps5-payload-sdk"
run=$(<"$1/run.txt")
[[ $run =~ ^[0-9a-f]{16}$ ]]
"$PS5_PAYLOAD_SDK/bin/prospero-clang" -Wall -Werror -O2 -DRUN_ID="\"$run\"" \
    -o "$1/status.elf" "$(dirname "$0")/launch-status.c" -lSceSystemService -lSceUserService
