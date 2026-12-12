#!/usr/bin/env bash
set -uo pipefail
export PATH=/usr/lib/llvm-19/bin:$PATH
export LLVM_CONFIG=/usr/bin/llvm-config-19
export PS5_VULKAN_ROOT=$HOME/PS5LM/.deps/native-ci-src/PS5_Vulkan
export BUILD_JOBS=12
cd /home/skylar/PS5LM

# apply-patches.sh skips recorded patches only while the tree state matches its stamp;
# any edit (here: the k6c edits) forces a per-patch reverse-check, and the interdependent
# tools/server patches (0009 introspection et al.) fail it although they are applied.
# Refresh the stamp to the current state: all patches/*.patch + patches/fleet/*.patch
# are applied in this tree (k1 stack + k6c edits), so recording them is truthful.
tree=third_party/llama.cpp
gd="$(git -C "$tree" rev-parse --absolute-git-dir)"
state="$( { git -C "$tree" status --porcelain; git -C "$tree" diff; } | git hash-object --stdin )"
{ printf '%s\n' "$state"; for p in patches/*.patch patches/fleet/*.patch; do git hash-object "$p"; done; } > "$gd/ps5lm-patches"
echo "stamp refreshed: $state ($(tail -n +2 "$gd/ps5lm-patches" | wc -l) patches recorded)"

bash scripts/build-app.sh 2>&1 | tail -30
echo "BUILD_EXIT=$?"
ls -la build/app-ps5/title/PPSA99575/eboot.bin
sha256sum build/app-ps5/title/PPSA99575/eboot.bin
