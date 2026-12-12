#!/bin/bash
F=/home/skylar/PS5LM/third_party/llama.cpp/src/llama-model.cpp

echo "=== [1] locate APR docs (both trees) ==="
for d in /home/skylar/PS5LM/docs /mnt/d/AIProjects/PS5LM/docs; do
  ls -la "$d" 2>/dev/null | grep -iE "apr|payload|console|porting" && echo "  ^^ in $d"
done

echo ""
echo "=== [2] docs/APR-TURBO.md (WSL) ==="
if [ -f /home/skylar/PS5LM/docs/APR-TURBO.md ]; then
  cat /home/skylar/PS5LM/docs/APR-TURBO.md
else
  echo "(not found in WSL docs)"
fi

echo ""
echo "=== [3] normalize_path full body (llama-model.cpp 1808-1845) ==="
sed -n '1808,1845p' "$F"

echo ""
echo "=== [4] Apr/Ampr declarations in the fork (extern/typedef/include context) ==="
grep -nE "extern|typedef|#include|__asm|\.globl|sceAmpr|sceKernelApr|INVALID_ID|APR_|ampr" "$F" | grep -iE "apr|ampr|extern \"C\"|typedef|INVALID_ID" | head -50
