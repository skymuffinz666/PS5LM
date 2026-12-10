#!/bin/bash
cd ~/PS5LM || exit 1
echo '=== local main vs origin/main ==='
git log --oneline -1 main
git log --oneline -4 origin/main
echo ''
echo '=== full upstream change list dc46c95..origin/main ==='
git diff --name-only dc46c95..origin/main
echo ''
echo '=== dirty tracked files ==='
git status --porcelain | grep -v '^??'
echo ''
echo '=== untracked ==='
git status --porcelain | grep '^??'
echo ''
echo '=== our diff: version.hpp + param.json ==='
git diff ps5/app/version.hpp ps5/app/sce_sys/param.json
echo ''
echo '=== our diff: CHANGELOG.md (first 50 lines) ==='
git diff CHANGELOG.md | head -50
echo ''
echo '=== upstream CHANGELOG diff dc46c95..origin/main (first 40 lines) ==='
git diff dc46c95..origin/main -- CHANGELOG.md | head -40
echo ''
echo '=== submodule state ==='
git submodule status
echo '--- llama.cpp dirty files:'
git -C third_party/llama.cpp status --porcelain | head -10
echo '--- ftpsrv dirty files:'
git -C third_party/ftpsrv status --porcelain | head -5
echo ''
echo '=== patch 0043 head ==='
head -12 patches/0043-qwen4exp-mtp-compact-kpool.patch
