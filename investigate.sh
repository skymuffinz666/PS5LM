#!/usr/bin/env bash
set -u
cd /home/skylar/PS5LM || exit 1
echo '=== 0108 patch head (format check) ==='
head -6 patches/0108-hybrid-idx-compact-state.patch
echo
echo '=== modified scripts diff --stat ==='
git diff --stat pre-stage-downloads.sh prefetch-deps.sh
echo
echo '=== pprpack file type ==='
file tools/pprpack/pprpack 2>&1 | head -1
echo
echo '=== stamp membership of untracked patches ==='
STAMP="$(git -C third_party/llama.cpp rev-parse --absolute-git-dir)/ps5lm-patches"
echo "stamp: $STAMP ($(wc -l < "$STAMP") lines)"
for p in patches/0095*.patch patches/0096*.patch patches/0097*.patch patches/0098*.patch patches/0099*.patch patches/0101*.patch patches/0102*.patch patches/0103*.patch patches/0104*.patch patches/0105*.patch patches/0106*.patch patches/0107*.patch patches/0108*.patch; do
  h=$(git hash-object "$p")
  if grep -qx "$h" "$STAMP"; then echo "IN-STAMP   $(basename "$p")"; else echo "NOT-STAMP $(basename "$p")"; fi
done
