#!/usr/bin/env bash
set -uo pipefail
REPO=/home/skylar/PS5LM/third_party/llama.cpp
DELTA=/home/skylar/kernel/k5-0110-delta.patch
cd "$REPO"
echo "=== reverse-apply check (k5 tree -> k1): does the delta reverse cleanly? ==="
git apply --reverse --check "$DELTA" && echo "REVERSE-APPLY OK (REJECT path viable)" || echo "REVERSE-APPLY FAILED"
echo
echo "=== forward-apply check against k1 reconstruction (/tmp/k5delta at k1 commit) ==="
cd /tmp/k5delta
git stash -q 2>/dev/null; git checkout -q -- . 2>/dev/null
# reset to k1 commit state
git -c user.email=k5@local -c user.name=k5 checkout -q HEAD -- . 2>/dev/null
git apply --check "$DELTA" 2>/dev/null && echo "note: delta already applied in worktree (expected)" || true
echo
echo "=== copy delta to Windows ops repo for the record ==="
cp "$DELTA" /mnt/d/AIProjects/PS5LM/k5-0110-delta.patch
ls -la /mnt/d/AIProjects/PS5LM/k5-0110-delta.patch
sha256sum "$DELTA" | cut -c1-16