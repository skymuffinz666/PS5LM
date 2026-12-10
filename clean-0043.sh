#!/usr/bin/env bash
# Remove the dead n_layer declaration from the MTP fix, regenerate patch 0043
# against base (HEAD + 0042), and restore the tree to base so the build
# applies the clean patch itself.
set -euo pipefail
LL=/home/skylar/PS5LM/third_party/llama.cpp
PT=/home/skylar/PS5LM/patches/0042-ps5-apr-turbo.patch
F=src/llama-memory-hybrid-idx.cpp
TREE=$LL/$F
DEAD='        const uint32_t n_layer     = model.hparams.n_layer();'

# 1. reconstruct base (HEAD + 0042, this file only)
rm -rf /tmp/basecheck && mkdir -p /tmp/basecheck/src
cd "$LL"
git show "HEAD:$F" > /tmp/basecheck/$F
cd /tmp/basecheck
git init -q .
git apply --include="$F" "$PT"
echo 'base reconstructed (HEAD + 0042)'

# 2. clean the tree file: drop the dead declaration
python3 - "$TREE" <<'PY'
import pathlib, sys
p = pathlib.Path(sys.argv[1])
lines = p.read_text(newline='').splitlines(keepends=True)
dead = '        const uint32_t n_layer     = model.hparams.n_layer();\n'
hits = [i for i, ln in enumerate(lines) if ln == dead]
assert len(hits) == 1, f'expected 1 dead-decl line, got {len(hits)}'
# sanity: it must sit right after the comment block and before n_layer_all
assert 'n_layer_all' in lines[hits[0] + 1], 'unexpected context after dead line'
del lines[hits[0]]
p.write_text(''.join(lines), newline='')
print(f'dead declaration removed (was line {hits[0] + 1})')
PY

# 3. regenerate the fix-only diff and validate both directions
diff -u --label "a/$F" --label "b/$F" "/tmp/basecheck/$F" "$TREE" > /tmp/0043-body.diff || true
echo "diff lines: $(wc -l < /tmp/0043-body.diff)"
cd "$LL"
git apply --reverse --check /tmp/0043-body.diff && echo 'reverse-check OK (tree == base + clean fix)'
cd /tmp/basecheck
git apply --check /tmp/0043-body.diff && echo 'forward-check OK (base + clean fix applies)'

# 4. assemble the patch file (same rationale header as before)
OUT=/home/skylar/PS5LM/patches/0043-qwen4exp-mtp-compact-kpool.patch
cat > "$OUT" <<'EOF'
PS5LM: compact QSA kpool spans the MTP (Nextn) layers, fixing the draft-context
GGML_ASSERT(il < compact_raw_k.size()) in llama-memory-hybrid-idx.cpp when
--spec-type draft-mtp builds its draft context on qwen4exp models.

The MTP draft memory filters select layers [n_layer, n_layer_all) (see the qwen4exp
MTP branch in llama-model.cpp), but the compact-array fill loop only walked
[0, n_layer), so the draft context got zero compact slots and the graph build
asserted on layer n_layer. The arrays, the ggml context overhead and the fill
loop now span n_layer_all. The trunk context is unchanged: its filters still
exclude the Nextn layers, so slot n_layer stays nullptr and the assert still
guards misuse.
EOF
cat /tmp/0043-body.diff >> "$OUT"
cd "$LL"
git apply --reverse --check "$OUT" && echo 'assembled clean patch reverse-check OK'

# 5. restore the tree to base so the build applies 0043 itself
cp /tmp/basecheck/$F "$TREE"
cd "$LL"
git apply --reverse --check "$PT" && echo '0042 reverse OK (tree at base)'
git apply --check "$OUT" && echo '0043 forward OK (build can apply the clean patch)'
if git apply --reverse --check "$OUT" 2>/dev/null; then
  echo 'WARN: 0043 reverse still applies - tree not reverted'
else
  echo '0043 reverse fails as expected (tree at base)'
fi

echo '=== stamp comparison ==='
stamp="$(git rev-parse --absolute-git-dir)/ps5lm-patches"
cur="$( { git status --porcelain; git diff; } | git hash-object --stdin)"
echo "current state: $cur"
if [ -f "$stamp" ]; then
  echo "stamp state:   $(head -n 1 "$stamp")"
fi
echo '=== new patch body ==='
cat /tmp/0043-body.diff
