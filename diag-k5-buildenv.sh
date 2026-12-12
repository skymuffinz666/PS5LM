#!/usr/bin/env bash
set -uo pipefail
echo "=== .deps layout: which PS5_Vulkan path exists? ==="
ls -d /home/skylar/PS5LM/.deps/src/PS5_Vulkan /home/skylar/PS5LM/.deps/native-ci-src/PS5_Vulkan 2>/dev/null
echo
echo "=== build wrapper scripts? ==="
ls -la /home/skylar/PS5LM/*.sh 2>/dev/null | grep -iv diag | head
echo
echo "=== how was build-k1 invoked? (look for a wrapper/log header with env) ==="
grep -n 'PS5_VULKAN_ROOT\|LLVM_CONFIG\|BUILD_JOBS\|build-app' /home/skylar/build-k1.log 2>/dev/null | head
echo
echo "=== llvm-config-19 present? ==="
ls -la /usr/bin/llvm-config-19 2>/dev/null || echo "no llvm-config-19"
echo
echo "=== ninja: is the build up to date w.r.t. current tree? (dry run) ==="
cd /home/skylar/PS5LM/build/app-ps5 2>/dev/null && ninja -n 2>/dev/null | tail -15 || echo "no build dir / ninja dry-run failed"