#!/bin/bash
echo "=== [A] Path identity: is /home/skylar/PS5LM the same as /mnt/d/AIProjects/PS5LM? ==="
ls -ld /home/skylar/PS5LM 2>/dev/null
readlink -f /home/skylar/PS5LM 2>/dev/null
stat -c 'dev=%d inode=%i' /home/skylar/PS5LM/upstream-watch.md 2>/dev/null && echo "  (WSL-home upstream-watch.md exists)"
stat -c 'dev=%d inode=%i' /mnt/d/AIProjects/PS5LM/upstream-watch.md 2>/dev/null && echo "  (mnt/d upstream-watch.md exists)"

echo ""
echo "=== [B] normalize_path definition in the fork ==="
grep -rn "normalize_path" /home/skylar/PS5LM/third_party/llama.cpp/src/llama-model.cpp | head
echo "--- body ---"
awk '/normalize_path/{f=1} f{print NR": "$0} f&&/}/{c++; if(c>=1 && /return|^\s*}/){exit}}' /home/skylar/PS5LM/third_party/llama.cpp/src/llama-model.cpp 2>/dev/null | head -40

echo ""
echo "=== [C] Apr function prototypes / declarations in the fork (how they are declared) ==="
grep -rn "sceKernelApr\|sceAmpr\|INVALID_ID\|AprCtrl" /home/skylar/PS5LM/third_party/llama.cpp/src/*.h /home/skylar/PS5LM/third_party/llama.cpp/src/llama-model.cpp 2>/dev/null | grep -iE "extern|int sce|declare|prototype|INVALID_ID *=|#define|#pragma|dlsym|__import" | head -40

echo ""
echo "=== [D] Notes mentioning APR / .pkg / #159 / payload in repo docs ==="
for f in /home/skylar/PS5LM/upstream-watch.md /mnt/d/AIProjects/PS5LM/upstream-watch.md /home/skylar/PS5LM/README.md /mnt/d/AIProjects/PS5LM/README.md; do
  if [ -f "$f" ]; then
    echo "--- $f ---"
    grep -niE "apr|\.pkg|payload|#159|elfldr|dma" "$f" 2>/dev/null | head -25
  fi
done
