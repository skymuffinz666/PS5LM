#!/bin/bash
# tmp-probe-fix-in-lib.sh -- prove the spec_mtp_moe fix is inside the engine
# archives that the title pkgs link (model-build.sh line 102 globs $build/llama/*.a).
set -u
root=$HOME/PS5LM
build=$root/build/app-ps5/llama
echo "=== 1. speculative.cpp source + object mtimes ==="
stat -c '%y %n' "$root/third_party/llama.cpp/common/speculative.cpp" 2>/dev/null
find "$build" -name 'speculative*.o*' -exec stat -c '%y %n' {} \; 2>/dev/null | head -5
echo "=== 2. archives under build/llama (what model-build.sh links) ==="
find "$build" -maxdepth 3 -name '*.a' -exec stat -c '%y %s %n' {} \; 2>/dev/null | sort | head -20
echo "=== 3. is the fix symbol/text inside the common archive? ==="
for a in $(find "$build" -maxdepth 3 -name '*.a' 2>/dev/null); do
  if ar t "$a" 2>/dev/null | grep -q 'speculative'; then
    echo "archive with speculative objects: $a"
    ar t "$a" | grep speculative
  fi
done
echo "=== 4. does the archived speculative object contain the fix (moe_cache_size ternary)? ==="
for a in $(find "$build" -maxdepth 3 -name '*.a' 2>/dev/null); do
  tmp=$(mktemp -d)
  (cd "$tmp" && ar x "$a" $(ar t "$a" | grep 'speculative' | head -3) 2>/dev/null)
  for o in "$tmp"/*.o; do
    [ -f "$o" ] || continue
    if strings "$o" 2>/dev/null | grep -qi 'moe_cache_size\|MTP which needs'; then echo "fix-text candidate in $o"; fi
  done
  rm -rf "$tmp"
done
echo "=== 5. tree HEAD + dirty state (context) ==="
cd "$root/third_party/llama.cpp" && git log --oneline -1 && git status --porcelain -- common/speculative.cpp | head -3