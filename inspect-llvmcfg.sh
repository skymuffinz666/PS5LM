#!/bin/bash
cd ~/PS5LM || exit 1
SDK=.deps/native-ci-src/PS5_Vulkan/.deps/native/ps5-payload-sdk
echo "=== prospero-llvm-config ==="
cat "$SDK/bin/prospero-llvm-config" 2>/dev/null
echo "=== what it returns ==="
"$SDK/bin/prospero-llvm-config" --bindir 2>&1
echo "=== SDK ld.lld wrapper ==="
cat "$SDK/bin/ld.lld" 2>/dev/null
echo "=== can I write to /usr/lib/llvm-21/bin? ==="
touch /usr/lib/llvm-21/bin/.wtest 2>&1 && echo WRITABLE && rm -f /usr/lib/llvm-21/bin/.wtest || echo NOT-writable
echo "=== llvm-21 bin contents ==="
ls /usr/lib/llvm-21/bin/ 2>/dev/null | head -30
