#!/usr/bin/env bash
set -u
cd /home/skylar/PS5LM/third_party/llama.cpp || exit 1
RANGE="d2bceda3d..origin/master"
echo "=== k1/k2/k3 still in range? ==="
for c in 04586184c ae81d7f09 b11253a1d; do
  if git merge-base --is-ancestor "$c" origin/master 2>/dev/null; then
    echo "$c IN-RANGE: $(git log -1 --format='%s' "$c")"
  else
    echo "$c NOT-in-range/unknown"
  fi
done
echo
echo "=== Vulkan-touching commits in range (count) ==="
git log --oneline "$RANGE" -- ggml/src/ggml-vulkan/ | wc -l
echo "=== Vulkan-touching commits (subject) ==="
git log --format='%h %s' "$RANGE" -- ggml/src/ggml-vulkan/ | head -80
echo
echo "=== perf-keyword commits anywhere in range ==="
git log --format='%h %s' "$RANGE" | grep -iE 'vulkan|iq[0-9]|quant|matmul|mat-vec|dequant|decode|prefill|flash|fa |kernel|shader|dot product|grid|storage buffer|topk|sample' | head -80
