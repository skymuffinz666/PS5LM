#!/bin/bash
cd ~/PS5LM/patches || exit 1
for f in src/llama-memory-hybrid-idx.cpp src/llama-memory-hybrid-idx.h src/models/qwen4exp.cpp; do
  echo "== $f =="
  grep -l "a/$f" *.patch fleet/*.patch 2>/dev/null | tr '\n' ' '
  echo
done
