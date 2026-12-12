#!/bin/bash
DEPS=/home/skylar/PS5LM/.deps
echo "=== [1] Any CALLS to AprResolve / Apr init anywhere in .deps (usage examples) ==="
grep -rn "AprResolveFilepathsToIds\|AprCtrl\|AprInit" "$DEPS" 2>/dev/null | grep -viE "\.o:|Binary|asm\(|\.global|@function|sce_stubs/libkernel" | head -30

echo ""
echo "=== [2] Payload-SDK docs / README mentioning apr/ampr/dma/payload limits ==="
find "$DEPS" -iname "*.md" 2>/dev/null | head -20
echo "--- grep md for apr/ampr ---"
find "$DEPS" -iname "*.md" 2>/dev/null -exec grep -liE "ampr|apr|dma" {} \; 2>/dev/null | head

echo ""
echo "=== [3] ps5-payload-sdk target include kernel.h - any Apr prototypes? ==="
for h in "$DEPS/native-ci-src/PS5_PayloadSDK/include/ps5/kernel.h" "$DEPS/native-ci-src/PS5_PayloadSDK/platform/include/ps5platform/kernel.h"; do
  echo "--- $h ---"
  grep -niE "apr|ampr|directmemory|ResolveFilepaths" "$h" 2>/dev/null | head -20
done

echo ""
echo "=== [4] fork git log / comments about APR inactive or payload ==="
cd /home/skylar/PS5LM/third_party/llama.cpp 2>/dev/null && git log --oneline -15 2>/dev/null | head -15
echo "--- comments mentioning payload/pkg/apr in llama-model.cpp near engine ---"
grep -niE "payload|\.pkg|app0|not.*available|unavail|inactive|fallback to pread" /home/skylar/PS5LM/third_party/llama.cpp/src/llama-model.cpp | head -20
