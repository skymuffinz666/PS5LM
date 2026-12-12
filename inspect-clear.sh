#!/bin/bash
cd ~/PS5LM/third_party/llama.cpp || exit 1
echo "===== destructor + surrounding ====="
grep -n '~llama_memory_hybrid_idx\|llama_memory_hybrid_idx::~' src/llama-memory-hybrid-idx.cpp
echo "===== clear() at 358 (context) ====="
sed -n '350,375p' src/llama-memory-hybrid-idx.cpp
echo "===== clear() at 680 (context) ====="
sed -n '672,700p' src/llama-memory-hybrid-idx.cpp
echo "===== is there a NEW clear with inc_valid? ====="
grep -n 'inc_valid\|kpool_lay->epoch\|++kpool_lay->epoch\|++ lay.epoch\|lay->epoch' src/llama-memory-hybrid-idx.cpp | head
