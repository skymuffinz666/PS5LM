#!/usr/bin/env bash
set -euo pipefail
f=$(grep -rln "GGML_TYPE_IQ1_S" /home/skylar/PS5LM/third_party/llama.cpp/ggml/include 2>/dev/null | head -1)
echo "ENUM FILE: $f"
if [ -n "$f" ]; then
  grep -n -A 48 "enum ggml_type" "$f" | head -56
fi
echo "== tiled.cpp type list =="
grep -n "IQ1\|IQ2\|IQ3\|IQ4\|_K" /home/skylar/PS5LM/third_party/llama.cpp/ggml/src/ggml-cpu/tiled/tiled.cpp 2>/dev/null | head -24
