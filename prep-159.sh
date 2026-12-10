#!/usr/bin/env bash
set -euo pipefail
cd ~/PS5LM
for p in 0095-system-prompt-cache 0096-system-cache-persist 0097-sys-cache-pretail 0098-sys-cache-always; do
  git show "FETCH_HEAD:patches/$p.patch" > "patches/$p.patch"
done
ls -la patches/009*.patch
echo '--- stacked apply (rollback on any failure) ---'
cd third_party/llama.cpp
applied=()
for p in ../../patches/0095-system-prompt-cache.patch ../../patches/0096-system-cache-persist.patch ../../patches/0097-sys-cache-pretail.patch ../../patches/0098-sys-cache-always.patch; do
  if git apply --check "$p" 2>/dev/null; then
    git apply "$p"
    applied+=("$p")
    echo "OK   $p"
  else
    echo "FAIL $p - rolling back ${#applied[@]} applied patch(es)"
    for ((i=${#applied[@]}-1; i>=0; i--)); do
      git apply -R "${applied[$i]}" && echo "rolled back ${applied[$i]}"
    done
    exit 1
  fi
done
echo '--- all 4 patches apply cleanly on top of the current stack ---'
git status --porcelain | wc -l
