#!/usr/bin/env bash
set -uo pipefail
REPO=/home/skylar/PS5LM/third_party/llama.cpp
P=/home/skylar/PS5LM/patches/0109-vulkan-iq-gridtables-storage-buffer.patch
SH=ggml/src/ggml-vulkan/vulkan-shaders
TMP=/tmp/k5delta
rm -rf "$TMP"
mkdir -p "$TMP/$SH"
cd "$REPO"

# k1 .comp = HEAD .comp (NO patch touched mul_mat_vec_iq2_xxs.comp -> HEAD == k1 state)
git show "HEAD:$SH/mul_mat_vec_iq2_xxs.comp" > "$TMP/$SH/mul_mat_vec_iq2_xxs.comp"
# k1 types.glsl = HEAD types.glsl, then apply 0109's types.glsl hunk
git show "HEAD:$SH/types.glsl" > "$TMP/$SH/types.glsl"

# Extract ONLY the types.glsl section of 0109 (it is the last diff --git section)
awk -v sh="$SH/types.glsl" '
  /^diff --git / { inp = ($0 ~ sh) ? 1 : 0 }
  inp { print }
' "$P" > "$TMP/0109-types.patch"
echo "extracted 0109 types.glsl hunk: $(wc -l < "$TMP/0109-types.patch") lines"
head -4 "$TMP/0109-types.patch"

cd "$TMP"
git init -q
git apply "$TMP/0109-types.patch" 2>"$TMP/apply.err" \
  && echo "0109 types.glsl applied cleanly (git apply) -> k1 reconstruction" \
  || { echo "git apply failed:"; cat "$TMP/apply.err"; echo "trying patch -p1 ..."; patch -p1 -s < "$TMP/0109-types.patch" && echo "patch -p1 ok"; }

# sanity: k1 types.glsl must contain the storage-buffer init_iq_shmem (k1's change) and NOT the k5 guard
echo "--- k1 recon sanity ---"
grep -c 'iq_grid\[IQ2XXS_GRID_OFFSET' "$TMP/$SH/types.glsl" && echo "  (k1 init_iq_shmem copies from iq_grid: present)"
grep -c 'IQ2XXS_DIRECT_GRID' "$TMP/$SH/types.glsl" && echo "  WARN: k1 recon still has IQ2XXS_DIRECT_GRID (should be 0)" || echo "  (no IQ2XXS_DIRECT_GRID in k1 recon: correct)"

# commit k1 baseline, then overlay k5 (current tree) versions
git add -A && git -c user.email=k5@local -c user.name=k5 commit -qm k1-base
cp "$REPO/$SH/types.glsl" "$TMP/$SH/types.glsl"
cp "$REPO/$SH/mul_mat_vec_iq2_xxs.comp" "$TMP/$SH/mul_mat_vec_iq2_xxs.comp"

echo
echo "=== K5 DELTA PATCH (k1 -> k5) ==="
git diff > /home/skylar/kernel/k5-0110-delta.patch
cat /home/skylar/kernel/k5-0110-delta.patch
echo
echo "=== delta stat ==="
git diff --stat
echo "saved -> /home/skylar/kernel/k5-0110-delta.patch ($(stat -c%s /home/skylar/kernel/k5-0110-delta.patch 2>/dev/null) bytes)"