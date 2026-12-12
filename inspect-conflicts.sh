#!/bin/bash
cd ~/PS5LM/third_party/llama.cpp || exit 1
echo "===== hybrid-idx.cpp: includes (around cstdlib) ====="
grep -n '#include <c' src/llama-memory-hybrid-idx.cpp | head
echo "===== hybrid-idx.cpp: n_layer = model.hparams ====="
grep -n 'n_layer     = model.hparams\|n_layer *= *model.hparams' src/llama-memory-hybrid-idx.cpp
echo "===== hybrid-idx.cpp: clear() method ====="
grep -n 'void llama_memory_hybrid_idx::clear\|::clear(bool' src/llama-memory-hybrid-idx.cpp
echo "===== hybrid-idx.h: is_compact_kpool region ====="
grep -n 'is_compact_kpool\|is_kpool_direct_view' src/llama-memory-hybrid-idx.h
echo "===== qwen4exp.cpp: n_kv / get_n_kpool_new / direct_view ====="
grep -n 'inp->n_kv\|get_n_kpool_new\|direct_view\|inp->n_new' src/models/qwen4exp.cpp
