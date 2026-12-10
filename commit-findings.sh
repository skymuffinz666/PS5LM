#!/bin/bash
set -e
cd ~/PS5LM
# guard: only commit if the working tree has no other staged changes
if ! git diff --cached --quiet; then echo "ABORT: something already staged"; git diff --cached --name-only; exit 1; fi
cp /mnt/d/AIProjects/PS5LM/findings-ps5lm-qwen4.md docs/QWEN4-TUNING-FINDINGS.md
git add docs/QWEN4-TUNING-FINDINGS.md
git commit -m "docs: Qwen4-35B-A3B UD-IQ2_XXS tuning campaign findings on PS5 (FW 13.00)"
echo "--- result ---"
git log --oneline -2
git status --short | head -8
