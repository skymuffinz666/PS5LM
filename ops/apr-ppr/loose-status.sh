#!/usr/bin/env bash
# Compile the loose-folder launcher (sceLncUtilLaunchApp on a ShadowMount
# title dir) for an iteration title id. Usage: loose-status.sh <out.elf> <TITLE_ID> [RUN_ID]
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
out=${1:?output elf}
tid=${2:?title id}
run=${3:-loose}
vk=${PS5_VULKAN_ROOT:-$HOME/PS5LM/.deps/native-ci-src/PS5_Vulkan}
sdk=$vk/.deps/native/ps5-payload-sdk
export PATH=/usr/lib/llvm-19/bin:$PATH LLVM_CONFIG=/usr/bin/llvm-config-19
"$sdk/bin/prospero-clang" -Wall -Werror -O2 -DTITLE_ID="\"$tid\"" -DRUN_ID="\"$run\"" \
    -o "$out" "$here/launch-status.c" -lSceSystemService -lSceUserService
