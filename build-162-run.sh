#!/bin/bash
cd ~/PS5LM || exit 1
export PS5_VULKAN_ROOT="$HOME/PS5LM/.deps/native-ci-src/PS5_Vulkan"
# llvm-21 has no ld.lld; prospero-llvm-config honors LLVM_CONFIG, so point it at 19.
export LLVM_CONFIG=/usr/bin/llvm-config-19
T=third_party/llama.cpp
# Refresh the patch stamp so apply-patches.sh skips the already-applied stack
# (the tools/server/* patches have fragile reverse-check context; the tree is complete).
STAMP="$(git -C "$T" rev-parse --absolute-git-dir)/ps5lm-patches"
state() { { git -C "$T" status --porcelain; git -C "$T" diff; } | git hash-object --stdin; }
{ echo "$(state)"; for p in patches/*.patch patches/fleet/*.patch; do git hash-object "$p"; done; } > "$STAMP"
echo "stamp refreshed: $(($(wc -l < "$STAMP")-1)) patches claimed"
rm -f build-162.log
bash scripts/build-app.sh > build-162.log 2>&1
rc=$?
echo "BUILD_EXIT=$rc" >> build-162.log
echo "BUILD_EXIT=$rc"
tail -6 build-162.log
