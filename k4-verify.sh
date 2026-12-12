#!/usr/bin/env bash
set -u
cd /home/skylar/PS5LM/third_party/llama.cpp || exit 1
echo "=== ggml-vulkan.cpp: Q4_0 transpose registration (expect 1) ==="
grep -n 'dequant_q4_0_transpose' ggml/src/ggml-vulkan/ggml-vulkan.cpp
echo "=== vulkan-shaders-gen.cpp: generator one-liner (expect 1) ==="
grep -n 'tname == "q8_0" || tname == "q4_0"' ggml/src/ggml-vulkan/vulkan-shaders/vulkan-shaders-gen.cpp
echo "=== dequant_q4_0.comp: binding count (expect NO binding=2 / data_rows) ==="
grep -n 'binding = \|data_rows\|DEQUANT_TRANSPOSE' ggml/src/ggml-vulkan/vulkan-shaders/dequant_q4_0.comp
echo "=== diff vs backup (ggml-vulkan.cpp) ==="
diff /tmp/k4-backup/ggml-vulkan.cpp ggml/src/ggml-vulkan/ggml-vulkan.cpp
echo "=== diff vs backup (vulkan-shaders-gen.cpp) ==="
diff /tmp/k4-backup/vulkan-shaders-gen.cpp ggml/src/ggml-vulkan/vulkan-shaders/vulkan-shaders-gen.cpp
