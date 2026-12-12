#!/bin/bash
cd ~/PS5LM || exit 1
echo "===== WSL fork repo (~/PS5LM) ====="
echo "--- remote:"; git remote -v | head
echo "--- branch:"; git branch --show-current
echo "--- last commit:"; git log --oneline -1
echo "--- parent-repo status (patches/ etc):"; git status --porcelain | grep -v '^ M third_party' | head -20
echo "--- submodule status:"; git status --porcelain third_party/llama.cpp | head
echo "--- is patches/ tracked? sample:"; git ls-files patches/ | head -3
echo "--- stage-162 tracked?"; git ls-files stage-162/ | head -3; git status --porcelain stage-162/ 2>/dev/null | head -3
