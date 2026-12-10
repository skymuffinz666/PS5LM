#!/bin/bash
cd /home/skylar/PS5LM/third_party/llama.cpp || exit 1
echo '===== has_apr definition and setters ====='
grep -rn 'has_apr' src include | head -20
echo '===== apr_ members / n_expert apr tensors ====='
grep -rn 'apr' src/llama-model.cpp | grep -iv 'shadow\|// ' | head -20
echo '===== qwen4exp apr setup ====='
grep -rn -B2 -A6 'has_apr\s*=' src/models/qwen4exp.cpp src/llama-model.cpp include/llama-arch.h 2>/dev/null | head -40
