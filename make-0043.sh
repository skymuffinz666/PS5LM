#!/usr/bin/env bash
# Build the fix-only patch 0043 from the working tree, and sanity-check 0042.
set -euo pipefail
LL=/home/skylar/PS5LM/third_party/llama.cpp
PT=/home/skylar/PS5LM/patches/0042-ps5-apr-turbo.patch
F=src/llama-memory-hybrid-idx.cpp

cd "$LL"
echo '=== 0042 reverse-check on fixed tree ==='
if git apply --reverse --check "$PT"; then echo '0042 REVERSE-OK'; else echo '0042 REVERSE-FAIL'; fi

echo '=== rebuild base (HEAD + 0042, this file only) ==='
rm -rf /tmp/basecheck && mkdir -p /tmp/basecheck/src
git show "HEAD:$F" > "/tmp/basecheck/$F"
cd /tmp/basecheck
git init -q .
git apply --include="$F" "$PT"
echo 'base reconstructed: HEAD + 0042'

echo '=== generate fix-only diff ==='
diff -u --label "a/$F" --label "b/$F" "/tmp/basecheck/$F" "$LL/$F" > /tmp/0043-body.diff || true
echo "diff lines: $(wc -l < /tmp/0043-body.diff)"

echo '=== validate both directions ==='
cd "$LL"
git apply --reverse --check /tmp/0043-body.diff && echo 'reverse-check OK (tree == base + fix)'
cd /tmp/basecheck
git apply --check /tmp/0043-body.diff && echo 'forward-check OK (base + fix applies)'

echo '=== assemble patch file ==='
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

echo '=== final validation of assembled patch ==='
cd "$LL"
git apply --reverse --check "$OUT" && echo 'assembled patch reverse-check OK'
echo '--- patch head ---'
head -25 "$OUT"
ls -la "$OUT"
