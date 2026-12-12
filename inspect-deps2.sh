#!/bin/bash
cd ~/PS5LM || exit 1
V=.deps/native-ci-src/PS5_Vulkan
echo "=== native dir under native-ci-src ==="
ls -la "$V/.deps/native/" 2>/dev/null
echo "=== sdk ==="
ls -d "$V/.deps/native/ps5-payload-sdk" 2>/dev/null && ls "$V/.deps/native/ps5-payload-sdk/bin/" 2>/dev/null | head
echo "=== native tool ==="
ls -la "$V/build/host/ps5-native-tool" 2>/dev/null || echo NO-tool
echo "=== libc.prx ==="
ls -la "$V/runtime/libc.prx" 2>/dev/null || echo NO-libc
echo "=== radv archive ==="
ls -la "$V/.deps/native/radv-release/lib/libvulkan_radeon.ps5.a" 2>/dev/null || echo NO-radv
echo "=== who sets PS5_VULKAN_ROOT ==="
grep -rn 'PS5_VULKAN_ROOT' scripts/ tools/ 2>/dev/null | head
echo "=== native-ci-src top ==="
ls .deps/native-ci-src/ 2>/dev/null
