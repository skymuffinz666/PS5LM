#!/bin/bash
cd ~/PS5LM/build/app-ps5 || exit 1
echo "== candidates =="
find . -maxdepth 3 \( -name 'eboot*' -o -name '*.prx' \) -size +1M 2>/dev/null | head -6
for f in $(find . -maxdepth 3 -name 'eboot.bin' 2>/dev/null | head -2); do
  echo "== $f ($(stat -c %s "$f") bytes) =="
  sha256sum "$f"
  for s in 'left on disk' 'PS5 APR active' 'PS5 APR unavailable' 'PS5 APR disabled' 'shadow-live' 'moe-stream'; do
    if grep -qa "$s" "$f"; then echo "  FOUND: $s"; else echo "  absent: $s"; fi
  done
done
