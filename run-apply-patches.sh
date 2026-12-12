#!/bin/bash
cd ~/PS5LM || exit 1
echo "=== leftover .rej anywhere? ==="
find third_party/llama.cpp -name '*.rej' 2>/dev/null | head
echo "=== run apply-patches.sh as build-app.sh does ==="
scripts/apply-patches.sh third_party/llama.cpp patches/*.patch patches/fleet/*.patch 2>&1 | tail -20
echo "rc=$?"
echo "=== stamp now ==="
git -C third_party/llama.cpp rev-parse --absolute-git-dir
ls -la "$(git -C third_party/llama.cpp rev-parse --absolute-git-dir)/ps5lm-patches" 2>/dev/null && head -1 "$(git -C third_party/llama.cpp rev-parse --absolute-git-dir)/ps5lm-patches"
echo "=== dirty count after ==="
git -C third_party/llama.cpp status --porcelain | wc -l
