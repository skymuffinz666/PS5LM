#!/bin/bash
cd ~/PS5LM || exit 1
echo "=== models dir ==="
ls -la models/ 2>/dev/null | grep -iE 'gguf|draft|mtp|qwen' | head
echo "=== remote models (PS5) ==="
curl.exe --noproxy '*' --silent -G "http://192.168.1.44:8888/api/list" --data-urlencode 'path=/data/PS5LM/models' 2>/dev/null | tr ',' '\n' | grep -iE 'name|gguf' | head -20
echo "=== 0048: draft/MTP requirements ==="
grep -nE 'draft|mtp|spec_type|n_draft|draft_model' stage-162/0048-mtp-decode-and-prefill-perf.patch | head -20
echo "=== does common/arg or speculative reference MTP draft model flag? ==="
grep -rn 'spec-type\|draft' third_party/llama.cpp/common/arg.cpp 2>/dev/null | grep -iE 'mtp|draft' | head
echo "=== gguf metadata: MTP/head in model? (look for key) ==="
grep -aoE 'qwen4mtp|mtp_head|nextn|draft_[a-z_]+' models/*.gguf 2>/dev/null | sort -u | head
