#!/usr/bin/env bash
set -euo pipefail
cd ~/PS5LM/third_party/llama.cpp
echo '--- reverse-applying 0095-0098 (manual pre-apply) ---'
for p in ../../patches/0098-sys-cache-always.patch ../../patches/0097-sys-cache-pretail.patch ../../patches/0096-system-cache-persist.patch ../../patches/0095-system-prompt-cache.patch; do
  if git apply -R --check "$p" 2>/dev/null; then
    git apply -R "$p"
    echo "reversed $p"
  else
    echo "NOTE: $p does not reverse cleanly (may not be applied) - continuing"
  fi
done
echo '--- state vs stamp ---'
stamp="$(git rev-parse --absolute-git-dir)/ps5lm-patches"
state() { { git status --porcelain; git diff; } | git hash-object --stdin; }
if [ -f "$stamp" ] && [ "$(head -n 1 "$stamp")" = "$(state)" ]; then
  echo "STATE MATCHES STAMP - apply-patches.sh will skip 0001-0043 and apply 0095-0098 fresh"
else
  echo "WARNING: state does not match stamp - full recheck will run (old patches reverse-checked individually)"
fi
wc -l < "$stamp" 2>/dev/null || true
echo '--- remaining dirty file count ---'
git status --porcelain | wc -l
