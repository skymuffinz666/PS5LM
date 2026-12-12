#!/usr/bin/env bash
set -uo pipefail
echo "=== patches/ dir (public fork) — last few + count ==="
ls /home/skylar/PS5LM/patches/*.patch 2>/dev/null | tail -8
echo "count: $(ls /home/skylar/PS5LM/patches/*.patch 2>/dev/null | wc -l)"
echo
echo "=== k1 patch (0109) — files it touches ==="
grep '^diff --git\|^+++ \|^--- ' /home/skylar/PS5LM/patches/0109-*.patch 2>/dev/null | head -20
echo
echo "=== ~/kernel/k1-iq2-gridtables.patch — files touched ==="
grep '^diff --git' /home/skylar/kernel/k1-iq2-gridtables.patch 2>/dev/null | head
echo
echo "=== ~/kernel/k4-0110-rejected.patch — files touched (the k4 delta format) ==="
grep '^diff --git\|^+++ \|^--- ' /home/skylar/kernel/k4-0110-rejected.patch 2>/dev/null | head
echo "--- k4-rejected.patch head (first 30 lines) ---"
head -30 /home/skylar/kernel/k4-0110-rejected.patch 2>/dev/null
echo
echo "=== git stash / log / reflog in submodule (any k1-state commit?) ==="
cd /home/skylar/PS5LM/third_party/llama.cpp
git stash list 2>/dev/null | head
git log --oneline -3 2>/dev/null
echo "--- do the 2 k5 shader files differ from a 'patches-applied' state? show diff stat vs HEAD ---"
git diff --stat HEAD -- ggml/src/ggml-vulkan/vulkan-shaders/types.glsl ggml/src/ggml-vulkan/vulkan-shaders/mul_mat_vec_iq2_xxs.comp 2>/dev/null
echo
echo "=== apply-patches.sh — how patches are tracked/applied ==="
sed -n '1,40p' /home/skylar/PS5LM/scripts/apply-patches.sh 2>/dev/null