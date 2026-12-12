#!/bin/bash
cd ~/PS5LM || exit 1
SDK=.deps/native-ci-src/PS5_Vulkan/.deps/native/ps5-payload-sdk
echo "=== prospero-lld wrapper ==="
cat "$SDK/bin/prospero-lld" 2>/dev/null | head -70
echo "=== llvm dirs present ==="
ls -d /usr/lib/llvm-* 2>/dev/null
echo "=== ld.lld locations ==="
ls -la /usr/lib/llvm-*/bin/ld.lld 2>/dev/null
which ld.lld 2>/dev/null && ld.lld --version 2>/dev/null | head -1
echo "=== SDK bin ld.lld ==="
ls -la "$SDK/bin/ld.lld" 2>/dev/null
echo "=== clang version ==="
clang --version 2>/dev/null | head -1
