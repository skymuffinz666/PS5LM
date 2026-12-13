#!/bin/bash
# tmp-probe-abc.sh -- one-shot archaeology for the MTP/DFlash2 ABC campaign:
# (A) app source that logs "overrides the planner" -> override semantics
# (B) DFlash/DFlash2 impl requirements in the llama.cpp tree
cd /home/skylar/PS5LM || exit 1
echo "=== A. override message source ==="
grep -rn "overrides the planner" --include="*.c" --include="*.cpp" --include="*.h" --include="*.hpp" . 2>/dev/null | grep -v -e third_party -e "\.deps" -e "\.git/" | head -5
echo "=== B. ps5lm-app source files ==="
grep -rln "ps5lm-app" --include="*.c" --include="*.cpp" --include="*.h" . 2>/dev/null | grep -v -e third_party -e "\.deps" -e "\.git/" | head -8
echo "=== C. app-args handling in app source ==="
grep -rn "app-args" --include="*.c" --include="*.cpp" --include="*.h" . 2>/dev/null | grep -v -e third_party -e "\.deps" -e "\.git/" | head -12
echo "=== D. dflash impl class location ==="
grep -n "class common_speculative_impl_draft_dflash\|struct common_speculative_impl_draft_dflash" third_party/llama.cpp/common/speculative.cpp
echo "=== E. dflash family: draft model requirement ==="
sed -n '950,1030p' third_party/llama.cpp/common/speculative.cpp
echo "=== F. dflash/dspark/lilicorr flags in arg.cpp ==="
grep -n "dflash\|dspark\|lilicorr" third_party/llama.cpp/common/arg.cpp | head -20
echo "=== G. dflash docs ==="
grep -rln "dflash" third_party/llama.cpp/docs/ 2>/dev/null | head -5
echo "=== H. DFLASH2 in git history ==="
cd third_party/llama.cpp && git log --oneline -8 --all -S "DFLASH2" -- common/speculative.cpp 2>/dev/null | head -8; git log --oneline -5 -S "dflash2" 2>/dev/null | head -5
