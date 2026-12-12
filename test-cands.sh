#!/usr/bin/env bash
set -u
cd /home/skylar/PS5LM/third_party/llama.cpp || exit 1
mkdir -p /tmp/cand
CANDS="1352b6e50 afb813765 7c989a9cd ee3a81919 8f24c2288 ae81d7f09 b11253a1d 999c3ff8f 7d58ebd90"
for c in $CANDS; do
  git format-patch -1 "$c" --stdout > "/tmp/cand/$c.patch" 2>/dev/null
  subj=$(git log -1 --format='%s' "$c")
  files=$(git show --stat --format='' "$c" | grep -E '\|' | awk '{print $1}' | tr '\n' ' ')
  if git apply --check "/tmp/cand/$c.patch" 2>/tmp/cand/$c.err; then
    echo "CLEAN   $c  $subj"
  else
    echo "CONFLICT $c  $subj"
    echo "         files: $files"
    echo "         err: $(head -2 /tmp/cand/$c.err | tr '\n' ' ')"
  fi
done
