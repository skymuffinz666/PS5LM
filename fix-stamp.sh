#!/usr/bin/env bash
# Restore the ps5lm-patches stamp to a truthful cache for the current (base) tree
# state, then dry-run the patch phase exactly as build-app.sh invokes it.
set -euo pipefail
ROOT=/home/skylar/PS5LM
LL=$ROOT/third_party/llama.cpp
STAMP="$(git -C "$LL" rev-parse --absolute-git-dir)/ps5lm-patches"

state() { { git -C "$LL" status --porcelain; git -C "$LL" diff; } | git hash-object --stdin; }
cur="$(state)"
echo "current state: $cur"

# rebuild the stamp: state + hash of every patch except 0043 (all applied to this state)
tmp="$(mktemp)"
printf '%s\n' "$cur" > "$tmp"
for f in "$ROOT"/patches/*.patch "$ROOT"/patches/fleet/*.patch; do
    n=$(basename "$f")
    case "$n" in 0043*) continue ;; esac
    git -C "$LL" hash-object "$f" >> "$tmp"
done
cp "$STAMP" "$STAMP.bak-pre0043" 2>/dev/null || true
mv "$tmp" "$STAMP"
echo "stamp restored: $(wc -l < "$STAMP") lines (1 state + $(( $(wc -l < "$STAMP") - 1 )) patch hashes)"

# dry-run the patch phase exactly like build-app.sh does
"$ROOT/scripts/apply-patches.sh" "$LL" "$ROOT"/patches/*.patch "$ROOT"/patches/fleet/*.patch
echo 'apply-patches dry-run: OK'

# verify the clean fix landed and nothing else moved
F=$LL/src/llama-memory-hybrid-idx.cpp
echo '--- fix markers ---'
grep -c 'n_layer_all' "$F" || true
grep -c 'const uint32_t n_layer     = model.hparams.n_layer();' "$F" || true
echo '--- dead decl gone (expect 0), n_layer_all present (expect >=5) ---'
cd "$LL"
git apply --reverse --check "$ROOT/patches/0043-qwen4exp-mtp-compact-kpool.patch" && echo 'clean 0043 now applied (reverse OK)'
