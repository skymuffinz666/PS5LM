#!/bin/bash
echo "=== llvm-config binaries ==="
for c in llvm-config llvm-config-21 llvm-config-20 llvm-config-19 llvm-config-18; do
  p="$(command -v $c 2>/dev/null)"
  if [ -n "$p" ]; then echo "$c -> $p : bindir=$($c --bindir 2>/dev/null)"; fi
done
echo "=== /usr/lib/llvm-19/bin/llvm-config bindir ==="
/usr/lib/llvm-19/bin/llvm-config --bindir 2>/dev/null || echo NO-19-config
echo "=== ld.lld executable test (llvm-19) ==="
/usr/lib/llvm-19/bin/ld.lld --version 2>&1 | head -2
echo "=== ls llvm-19/bin/ld.lld and lld ==="
ls -la /usr/lib/llvm-19/bin/ld.lld /usr/lib/llvm-19/bin/lld 2>/dev/null
