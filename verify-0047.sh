#!/bin/bash
cd ~/PS5LM/third_party/llama.cpp || exit 1
echo "=== clear() count (expect 1) ==="
grep -c 'void llama_memory_hybrid_idx::clear(bool data)' src/llama-memory-hybrid-idx.cpp
echo "=== surviving clear() has both nvme + kpool_lay? ==="
awk '/void llama_memory_hybrid_idx::clear\(bool data\)/,/^}/' src/llama-memory-hybrid-idx.cpp | grep -E 'nvme_engine|kpool_lay|inc_valid' 
echo "=== cstring include ==="
grep -n '#include <cstring>' src/llama-memory-hybrid-idx.cpp
echo "=== .h declaration ==="
grep -n 'is_kpool_direct_view' src/llama-memory-hybrid-idx.h
echo "=== qwen4exp assignment ==="
grep -n 'inp->direct_view = mctx_hyb->is_kpool_direct_view' src/models/qwen4exp.cpp
echo "=== remove .rej files ==="
find . -name '*.rej' -delete -print
echo "=== done ==="
