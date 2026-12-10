#!/usr/bin/env bash
# Revert the working-tree fix so the build applies patch 0043 itself.
set -euo pipefail
LL=/home/skylar/PS5LM/third_party/llama.cpp
F=$LL/src/llama-memory-hybrid-idx.cpp

# rebuild the base (HEAD + 0042, this file only) in the same run - /tmp may not persist
rm -rf /tmp/basecheck && mkdir -p /tmp/basecheck/src
cd "$LL"
git show "HEAD:src/llama-memory-hybrid-idx.cpp" > /tmp/basecheck/src/llama-memory-hybrid-idx.cpp
cd /tmp/basecheck
git init -q .
git apply --include="src/llama-memory-hybrid-idx.cpp" /home/skylar/PS5LM/patches/0042-ps5-apr-turbo.patch
cd "$LL"
echo 'base reconstructed (HEAD + 0042)'

python3 - "$F" <<'PY'
import pathlib, sys
p = pathlib.Path(sys.argv[1])
s = p.read_text(newline='')
lines = s.splitlines(keepends=True)
out = [ln for ln in lines
       if '// the trunk is [0, n_layer)' not in ln
       and '// block at [n_layer, n_layer_all)' not in ln
       and '// compact arrays and the fill loop span' not in ln
       and 'const uint32_t n_layer_all = model.hparams.n_layer_all;' not in ln]
s2 = ''.join(out)
for a, b in [
    ('compact_raw_k.assign(n_layer_all, nullptr);',  'compact_raw_k.assign(n_layer, nullptr);'),
    ('compact_pool_k.assign(n_layer_all, nullptr);', 'compact_pool_k.assign(n_layer, nullptr);'),
    ('ggml_tensor_overhead() * 2 * (n_layer_all + 2)', 'ggml_tensor_overhead() * 2 * (n_layer + 2)'),
    ('for (uint32_t il = 0; il < n_layer_all; ++il)', 'for (uint32_t il = 0; il < n_layer; ++il)'),
]:
    assert s2.count(a) == 1, (a, s2.count(a))
    s2 = s2.replace(a, b)
base = pathlib.Path('/tmp/basecheck/src/llama-memory-hybrid-idx.cpp').read_text(newline='')
if s2 != base:
    print('MISMATCH vs reconstructed base:', file=sys.stderr)
    import difflib
    for d in list(difflib.unified_diff(base.splitlines(), s2.splitlines(), lineterm=''))[:30]:
        print(d, file=sys.stderr)
    sys.exit(1)
p.write_text(s2, newline='')
print('revert applied; file is byte-identical to base (HEAD + 0042)')
PY

cd "$LL"
echo '=== patch checks ==='
git apply --reverse --check /home/skylar/PS5LM/patches/0042-ps5-apr-turbo.patch && echo '0042 reverse OK'
git apply --check /home/skylar/PS5LM/patches/0043-qwen4exp-mtp-compact-kpool.patch && echo '0043 forward OK (build can apply it)'
if git apply --reverse --check /home/skylar/PS5LM/patches/0043-qwen4exp-mtp-compact-kpool.patch 2>/dev/null; then
  echo 'WARN: 0043 reverse still applies - fix not fully removed'
else
  echo '0043 reverse fails as expected (fix removed from tree)'
fi

echo '=== stamp state comparison ==='
stamp="$(git rev-parse --absolute-git-dir)/ps5lm-patches"
if [ -f "$stamp" ]; then
  cur="$( { git status --porcelain; git diff; } | git hash-object --stdin)"
  old="$(head -n 1 "$stamp")"
  echo "current state: $cur"
  echo "stamp state:   $old"
  if [ "$cur" = "$old" ]; then
    echo 'STAMP MATCHES: build skips 0001-0042 and applies 0043'
  else
    echo 'STAMP DIFFERS: build re-checks each patch (base tree should reverse-OK all, then apply 0043)'
  fi
else
  echo 'no stamp file: build checks each patch individually (base tree should pass all)'
fi
