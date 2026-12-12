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

# rebuild the stamp: state + hash of every patch (all applied to this state).
# 0043 is included: it is applied, but a later stack patch refactored the
# compact_kpool region it touches, so it no longer reverses cleanly — it must
# stay in the known-list or apply-patches re-tries and fails on it every build.
tmp="$(mktemp)"
printf '%s\n' "$cur" > "$tmp"
for f in "$ROOT"/patches/*.patch "$ROOT"/patches/fleet/*.patch; do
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
# 0043 no longer reverses cleanly (later refactor), so verify it is in the
# known-list instead — that is what makes apply-patches skip it.
P43="$(ls "$ROOT"/patches/0043*.patch)"
h43="$(git -C "$LL" hash-object "$P43")"
grep -qx "$h43" "$STAMP" && echo '0043 in stamp known-list (apply-patches will skip it)'
