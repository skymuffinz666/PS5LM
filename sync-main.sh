#!/bin/bash
cd ~/PS5LM || exit 1

echo '=== commit 1: patch 0043 ==='
git add patches/0043-qwen4exp-mtp-compact-kpool.patch
git commit -q -m "patches: 0043 compact QSA kpool spans the MTP (Nextn) layers, fixing the qwen4exp draft-context assert" || { echo 'COMMIT1 FAIL'; exit 1; }
git log --oneline -1

echo '=== commit 2: v0.11.1 release files ==='
git add CHANGELOG.md ps5/app/version.hpp ps5/app/sce_sys/param.json
git commit -q -m "app: v0.11.1 - qwen4exp MTP draft-context fix (patch 0043)" || { echo 'COMMIT2 FAIL'; exit 1; }
git log --oneline -3

echo '=== fetch fork ==='
git fetch fork || echo 'fetch fork FAILED (continuing)'

echo '=== rebase local commits onto fork/main (fork already has the docs commit) ==='
git rebase --onto fork/main dc46c95 main 2>&1 | tail -6
rc=$?
echo "rebase rc=$rc"

if [ $rc -ne 0 ]; then
  echo '=== rebase stopped; conflict state ==='
  git status --porcelain | grep -v '^??' | head -10
  echo '=== conflicted hunks ==='
  git diff --diff-filter=U --name-only
  exit $rc
fi

echo '=== post-rebase verification ==='
git log --oneline -6
echo '--- status (tracked):'
git status --porcelain | grep -v '^??'
echo '--- CHANGELOG sanity: both entries present?'
grep -n '## \[0.11.1\]' CHANGELOG.md | head -2
grep -n 'USB keyboard, USB mouse' CHANGELOG.md | head -2
echo '--- version files:'
grep PS5LM_VERSION ps5/app/version.hpp
grep contentVersion ps5/app/sce_sys/param.json
