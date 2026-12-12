#!/bin/bash
cd ~/PS5LM/third_party/llama.cpp || exit 1
echo "=== the error message source ==="
grep -rn 'found no routed expert tensor in host memory' src/ common/ 2>/dev/null | head
echo "=== moe-stream + draft interaction in speculative.cpp ==="
grep -n 'moe_stream\|moe-stream\|cpu_moe\|draft.*device\|n_gpu_layers.*draft\|draft.*n_gpu' common/speculative.cpp | head -20
echo "=== how draft model params are derived from main params ==="
grep -n 'draft\|spec' common/speculative.cpp | grep -iE 'moe|device|ngl|gpu_layers|cpu' | head
echo "=== draft device / cpu-moe flags in arg.cpp ==="
grep -nE '"--spec-draft-device"|"--cpu-moe-draft"|"--spec-draft-cpu-moe"|"--gpu-layers-draft"|"--spec-draft-ngl"|"--n-gpu-layers-draft"' common/arg.cpp
echo "=== does moe-stream have a per-model or draft disable? ==="
grep -rn 'moe_stream' src/llama-graph.cpp src/llama-model.cpp common/arg.cpp 2>/dev/null | grep -iE 'draft|spec|disable|off|false|= *0' | head
