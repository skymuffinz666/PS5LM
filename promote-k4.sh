#!/usr/bin/env bash
# k4 REJECTED. This script: (1) records a clean k4-only delta patch for the archive,
# (2) reverts the 3 k4-edited files in the live tree back to the k1 (base+stack) state,
# (3) verifies the revert, (4) refreshes the stamp.
set -euo pipefail
ROOT=/home/skylar/PS5LM
LL=$ROOT/third_party/llama.cpp
WT=/tmp/k4-promote-wt
STAGE=$HOME/kernel/k4-0110-rejected.patch
PREK4=/tmp/k4-prek4
FILES=(
  ggml/src/ggml-vulkan/ggml-vulkan.cpp
  ggml/src/ggml-vulkan/vulkan-shaders/vulkan-shaders-gen.cpp
  ggml/src/ggml-vulkan/vulkan-shaders/dequant_q4_0.comp
)

echo "=== 1. fresh worktree at base + full stack (= k1 state for these files) ==="
git -C "$LL" worktree remove --force "$WT" 2>/dev/null || true
rm -rf "$WT"; rm -rf "$PREK4"; mkdir -p "$PREK4"
git -C "$LL" worktree add --detach "$WT" d2bceda3d >/dev/null 2>&1
"$ROOT/scripts/apply-patches.sh" "$WT" "$ROOT"/patches/*.patch "$ROOT"/patches/fleet/*.patch >/dev/null 2>&1
echo "stack applied; worktree dirty files: $(git -C "$WT" status --porcelain | wc -l)"

echo "=== 2. commit the stack so git diff isolates ONLY k4 ==="
git -C "$WT" add -A >/dev/null 2>&1
git -C "$WT" -c user.email=k4@local -c user.name=k4 commit -m "stack (base+57)" >/dev/null 2>&1
echo "committed stack: $(git -C "$WT" rev-parse --short HEAD)"

echo "=== 3. save pre-k4 (k1) versions + overlay current k4 versions ==="
for f in "${FILES[@]}"; do
  mkdir -p "$PREK4/$(dirname "$f")"
  cp "$WT/$f" "$PREK4/$f"          # pre-k4 (k1) version
  cp "$LL/$f" "$WT/$f"             # overlay current (k4) version
done
echo "saved pre-k4 to $PREK4; overlaid k4 into worktree"

echo "=== 4. generate k4-only delta (record) ==="
git -C "$WT" diff -- "${FILES[@]}" > "$STAGE"
echo "patch: $STAGE ($(wc -l < "$STAGE") lines)"
git -C "$WT" diff --stat -- "${FILES[@]}"

echo "=== 5. REVERT live tree: reverse-apply the k4 delta (surgical) ==="
git -C "$LL" apply -R --check "$STAGE" && git -C "$LL" apply -R "$STAGE"
echo "reverse-applied k4 delta to live tree"
echo "--- cross-check: reverted files == pre-k4 (worktree base+stack) versions? ---"
for f in "${FILES[@]}"; do
  if diff -q "$PREK4/$f" "$LL/$f" >/dev/null; then echo "  $f: MATCHES pre-k4"; else echo "  $f: DIFFERS from pre-k4 (live tree had drift; k4 hunks still removed)"; fi
done

echo "=== 6. verify revert (k4 markers must be GONE) ==="
if grep -q 'pipeline_dequant_transpose\[GGML_TYPE_Q4_0\]' "$LL/ggml/src/ggml-vulkan/ggml-vulkan.cpp"; then
  echo "  ERROR: Q4_0 registration still present"; exit 1
else echo "  Q4_0 registration GONE (good)"; fi
if grep -q 'dequant_q4_0_transpose' "$LL/ggml/src/ggml-vulkan/vulkan-shaders/vulkan-shaders-gen.cpp"; then
  echo "  ERROR: generator still references q4_0 transpose"; exit 1
else echo "  generator q4_0 transpose GONE (good)"; fi
# dequant_q4_0.comp must equal base d2bceda3d (no stack patch touches it)
if git -C "$LL" show d2bceda3d:ggml/src/ggml-vulkan/vulkan-shaders/dequant_q4_0.comp | diff -q - "$LL/ggml/src/ggml-vulkan/vulkan-shaders/dequant_q4_0.comp" >/dev/null; then
  echo "  dequant_q4_0.comp == base d2bceda3d (good)"
else echo "  ERROR: dequant_q4_0.comp differs from base"; exit 1; fi
# Q8_0 registration must remain (k1/base state)
grep -q 'pipeline_dequant_transpose\[GGML_TYPE_Q8_0\]' "$LL/ggml/src/ggml-vulkan/ggml-vulkan.cpp" && echo "  Q8_0 registration intact (good)" || { echo "  ERROR: Q8_0 registration missing"; exit 1; }

echo "=== 7. cleanup worktree ==="
git -C "$LL" worktree remove --force "$WT" 2>/dev/null || true
rm -rf "$WT"

echo "=== 8. refresh stamp to the reverted (k1) tree ==="
bash /mnt/d/AIProjects/PS5LM/fix-stamp.sh

echo "=== K4-REVERT-DONE: tree back to k1, record patch at $STAGE ==="
