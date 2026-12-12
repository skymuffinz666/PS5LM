#!/bin/bash
cd ~/PS5LM/third_party/llama.cpp || exit 1
echo "=== local draft model file flag ==="
grep -nE '"--model-draft"|"--draft"|"--spec-draft"|model-draft|draft-model|"--draft-model"' common/arg.cpp | head
echo "=== all draft-related arg names ==="
grep -oE '"--[a-z-]*draft[a-z-]*"' common/arg.cpp | sort -u
echo "=== how draft model path is stored (params) ==="
grep -nE 'draft_model|model_draft|path_draft|draft_path' common/common.h | head
echo "=== speculative draft model load ==="
grep -n 'draft_model\|load_draft\|draft.*gguf\|params.*draft' common/speculative.cpp | head
echo "=== n_mtp_layers / chain_heads defaults (0048) ==="
grep -nE 'n_mtp_layers|chain_heads|is_mem_shared' common/speculative.cpp | head
