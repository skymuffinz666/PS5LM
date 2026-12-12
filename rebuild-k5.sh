#!/usr/bin/env bash
set -uo pipefail
export PATH=/usr/lib/llvm-19/bin:$PATH
export LLVM_CONFIG=/usr/bin/llvm-config-19
export PS5_VULKAN_ROOT="$HOME/PS5LM/.deps/native-ci-src/PS5_Vulkan"
export BUILD_JOBS=12
cd "$HOME/PS5LM"
echo "=== k5 incremental rebuild start: $(date -u) ==="
bash scripts/build-app.sh > /home/skylar/build-k5-rebuild.log 2>&1
rc=$?
echo "=== build rc=$rc ==="
tail -8 /home/skylar/build-k5-rebuild.log
echo
echo "=== output eboot identity ==="
sha256sum /home/skylar/PS5LM/build/app-ps5/title/PPSA99575/eboot.bin
stat -c '%s bytes  mtime=%y' /home/skylar/PS5LM/build/app-ps5/title/PPSA99575/eboot.bin
echo
echo "=== grep build log for errors/warnings of note ==="
grep -in 'error\|FAILED\|ninja: build stopped' /home/skylar/build-k5-rebuild.log | head -10
echo "(end error grep)"