#!/usr/bin/env bash
set -uo pipefail
cd "$HOME/PS5LM/third_party/llama.cpp"
gd=$(git rev-parse --absolute-git-dir)
echo "gitdir=$gd"
stamp="$gd/ps5lm-patches"
if [ -f "$stamp" ]; then
  echo "stamp exists: $(wc -l < "$stamp") lines"
  echo "--- first line (state hash) ---"
  head -1 "$stamp"
else
  echo "NO STAMP FILE"
fi
echo "--- current state hash ---"
{ git status --porcelain; git diff; } | git hash-object --stdin
echo "--- git dir real path ---"
git rev-parse --git-dir
readlink -f "$(git rev-parse --git-dir)"