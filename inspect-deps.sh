#!/bin/bash
cd ~/PS5LM || exit 1
echo "=== .deps/src ==="
ls -la .deps/src/ 2>/dev/null
echo "=== PS5_Vulkan/.deps/native ==="
ls -la .deps/src/PS5_Vulkan/.deps/native/ 2>/dev/null
echo "=== find libvulkan_radeon.ps5.a anywhere ==="
find . -name 'libvulkan_radeon.ps5.a' 2>/dev/null | head
echo "=== find radv-release dirs ==="
find . -type d -name 'radv*' 2>/dev/null | head
echo "=== ps5-native-tool present? ==="
ls -la .deps/src/PS5_Vulkan/build/host/ps5-native-tool 2>/dev/null || echo NO-tool
echo "=== PS5_VULKAN_ROOT env? ==="
echo "PS5_VULKAN_ROOT=${PS5_VULKAN_ROOT:-unset}"
echo "=== build-radv.sh present? ==="
ls -la .deps/src/PS5_Vulkan/tools/build-radv.sh 2>/dev/null || echo NO-build-radv
