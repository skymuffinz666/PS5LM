#!/bin/bash
# Isolation variant: stack (0001-0108+fleet) + 0049 + 0050 ONLY (drop 0047+0048).
# Hypothesis: #162's decode regression (-4..-5) comes from 0047's inc_hit rework;
# the prefill +14% comes from 0049/0050. This variant keeps prefill, drops the cost.
set -u
cd ~/PS5LM || exit 1
T=third_party/llama.cpp
STAGE=stage-162
BK=$STAGE/backup-iso-$(date +%H%M%S)
mkdir -p "$BK"

echo "=== 1. backup current reconciled tree ==="
git -C "$T" diff > "$BK/tracked-dirty.diff"
git -C "$T" status --porcelain | grep '^??' | sed 's/^?? //' > "$BK/untracked-list.txt"
tar czf "$BK/untracked.tar.gz" -C "$T" -T "$BK/untracked-list.txt" 2>/dev/null
cp "$(git -C "$T" rev-parse --absolute-git-dir)/ps5lm-patches" "$BK/stamp.bak" 2>/dev/null
echo "backup: $(wc -l < "$BK/tracked-dirty.diff") diff lines, $(wc -l < "$BK/untracked-list.txt") untracked files -> $BK"

echo "=== 2. reset tree to d2bceda3d ==="
git -C "$T" reset --hard -q
git -C "$T" clean -qfd
echo "dirty after reset: $(git -C "$T" status --porcelain | wc -l)"

echo "=== 3. re-apply full stack (56 patches) ==="
PATCHES=$(for p in patches/*.patch patches/fleet/*.patch; do readlink -f "$p"; done)
bash scripts/apply-patches.sh "$T" $PATCHES 2>&1 | tail -5
echo "dirty after stack: $(git -C "$T" status --porcelain | wc -l)"

echo "=== 4. apply 0049 + 0050 (raw; were clean on full tree) ==="
cd "$T" || exit 1
for P in ../../stage-162/0049-moe-apr-shaders-and-fixes.patch ../../stage-162/0050-parallel-direct-vram-loader.patch; do
  echo "--- $P:"
  if git apply --check "$P" 2>/dev/null; then echo "  check: CLEAN"; else echo "  check: CONFLICT"; fi
done
for P in ../../stage-162/0049-moe-apr-shaders-and-fixes.patch ../../stage-162/0050-parallel-direct-vram-loader.patch; do
  git apply --reject "$P" 2>&1 | grep -iE 'reject|error' | head -10
done
echo "rejects: $(find . -name '*.rej' | wc -l)"
find . -name '*.rej' -delete
cd ~/PS5LM || exit 1

echo "=== 5. final state ==="
echo "dirty files: $(git -C "$T" status --porcelain | wc -l)"
echo "qsa-nvme-kv present: $(ls "$T"/src/llama-qsa-nvme-kv.cpp 2>/dev/null && echo yes || echo NO)"
echo "introspect present: $(ls "$T"/tools/server/server-introspect.cpp 2>/dev/null && echo yes || echo NO)"
echo "0047 markers (should be ABSENT): is_kpool_direct_view=$(grep -c is_kpool_direct_view "$T"/src/llama-memory-hybrid-idx.h 2>/dev/null)"
echo "0049 markers (should be PRESENT): early-exit in mul_mat_vec_q4_k=$(grep -c 'early' "$T"/ggml/src/ggml-vulkan/vulkan-shaders/mul_mat_vec_q4_k.comp 2>/dev/null)"
echo "ISO-PREP DONE"
