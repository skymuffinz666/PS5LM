#!/bin/bash
cd ~/PS5LM/third_party/llama.cpp || exit 1
P=../../stage-162/0049-moe-apr-shaders-and-fixes.patch
echo "=== 0049 ggml-vulkan.cpp: hunk headers (line ranges) ==="
awk '/^diff --git a\/ggml\/src\/ggml-vulkan\/ggml-vulkan.cpp/{f=1;next} f&&/^diff --git/{f=0} f' "$P" | grep -E '^@@' | head -40
echo "=== fence/sync-related added lines in 0049 ggml-vulkan.cpp ==="
awk '/^diff --git a\/ggml\/src\/ggml-vulkan\/ggml-vulkan.cpp/{f=1;next} f&&/^diff --git/{f=0} f' "$P" | grep -E '^\+' | grep -iE 'fence|waitEvents|pipelineStage|vkCmdPipelineBarrier|subctx|barrier|sync|flush|wait' | head -25
echo "=== shadow_logits added lines (the prefill win) ==="
awk '/^diff --git a\/ggml\/src\/ggml-vulkan\/ggml-vulkan.cpp/{f=1;next} f&&/^diff --git/{f=0} f' "$P" | grep -E '^\+' | grep -i 'shadow_logits' | head
echo "=== ggml-backend.cpp +68: what is it? ==="
awk '/^diff --git a\/ggml\/src\/ggml-backend.cpp/{f=1;next} f&&/^diff --git/{f=0} f' "$P" | grep -E '^\+' | grep -vE '^\+\+\+' | head -20
