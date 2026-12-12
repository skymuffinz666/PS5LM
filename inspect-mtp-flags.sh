#!/bin/bash
cd ~/PS5LM/third_party/llama.cpp || exit 1
echo "=== spec-type options in arg.cpp ==="
grep -n 'spec.type\|spec_type\|"mtp"\|"ngram' common/arg.cpp | head
echo "=== draft model flag ==="
grep -n 'model.draft\|draft.model\|model_draft\|"--draft\|draft-' common/arg.cpp | head
echo "=== MTP-specific flags (draft max tokens, etc.) ==="
grep -nE 'draft|max.tok|n_draft|draft_n' common/arg.cpp | head
echo "=== how speculative.cpp picks mtp vs ngram ==="
grep -n 'MTP\|mtp\|LLAMA_spec_type\|draft' common/speculative.cpp | head -15
echo "=== 0048: what MTP flags/params does it touch? ==="
grep -nE 'spec_type|draft|mtp|n_max|n_min' ../../stage-162/0048-mtp-decode-and-prefill-perf.patch | grep -iE 'arg|draft|mtp|spec' | head
