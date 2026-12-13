#!/bin/bash
# tmp-probe-mtp-flags.sh -- verify the engine-side flag surface for the MTP/DFlash2 ABC arms:
# (A) arg.cpp: draft-mtp / spec-draft flags, ctkd/ctvd, n-ubatch
# (B) speculative.cpp: draft-mtp ctor -- does it need a separate draft model (-md)?
# (C) moeestats-patch.diff: spec_mtp_moe hunk context (WSL copy of the tree patch)
cd /home/skylar/PS5LM || exit 1
echo "=== A1. spec-type / spec-draft flags in arg.cpp ==="
grep -n 'spec-type\|spec-draft\|spec-ngram' third_party/llama.cpp/common/arg.cpp | head -30
echo "=== A2. ctkd/ctvd + draft cache flags ==="
grep -n 'ctkd\|ctvd\|draft.*cache\|cache-type-k-draft' third_party/llama.cpp/common/arg.cpp | head -12
echo "=== A3. n-ubatch ==="
grep -n 'n-ubatch\|n_ubatch' third_party/llama.cpp/common/arg.cpp | head -8
echo "=== B. draft-mtp implementation ==="
grep -n 'DRAFT_MTP\|draft_mtp\|spec_mtp' third_party/llama.cpp/common/speculative.cpp | head -20
echo "=== B2. draft-mtp ctor region ==="
awk '/COMMON_SPECULATIVE_TYPE_DRAFT_MTP/{found=NR} found && NR>=found-40 && NR<=found+5' third_party/llama.cpp/common/speculative.cpp | head -60
echo "=== C. spec_mtp_moe hunk context (patch in tree?) ==="
grep -rn 'spec_mtp_moe' --include='*.cpp' --include='*.h' --include='*.diff' . 2>/dev/null | grep -v '\.git/' | head -8
echo "=== C2. moe_cache_size + speculative interplay in src ==="
grep -rn -B4 -A6 'spec_mtp_moe' third_party/llama.cpp/src/llama-graph.cpp third_party/llama.cpp/src/*.cpp 2>/dev/null | head -40