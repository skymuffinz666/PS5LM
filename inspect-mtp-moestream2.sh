#!/bin/bash
cd ~/PS5LM/third_party/llama.cpp || exit 1
echo "=== llama-model.cpp 3120-3160 (moe-stream host-memory check) ==="
sed -n '3120,3160p' src/llama-model.cpp
echo "=== speculative.cpp 3040-3095 (draft params / moe inheritance) ==="
sed -n '3040,3095p' common/speculative.cpp
echo "=== cpu_moe flag semantics in arg.cpp ==="
grep -nE '"--cpu-moe"|"--n-cpu-moe"|"--spec-draft-cpu-moe"' common/arg.cpp
sed -n '4255,4265p' common/arg.cpp
