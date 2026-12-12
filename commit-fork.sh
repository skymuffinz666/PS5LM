#!/usr/bin/env bash
set -euo pipefail
cd /home/skylar/PS5LM || exit 1

# --- stage exactly the reviewed set: patches 0095-0109 + tooling ---
git add \
  patches/0095-system-prompt-cache.patch \
  patches/0096-system-cache-persist.patch \
  patches/0097-sys-cache-pretail.patch \
  patches/0098-sys-cache-always.patch \
  patches/0099-sys-cache-draft-kv-fingerprint.patch \
  patches/0101-sys-cache-lru.patch \
  patches/0102-anthropic-billing-header-strip.patch \
  patches/0103-sys-cache-anchors.patch \
  patches/0104-sys-cache-mtmd.patch \
  patches/0105-sys-cache-review-fixes.patch \
  patches/0106-anthropic-billing-header-parts.patch \
  patches/0107-qsa-nvme-kv-block-lru.patch \
  patches/0108-hybrid-idx-compact-state.patch \
  patches/0109-vulkan-iq-gridtables-storage-buffer.patch \
  build-rw.sh cmp-patches.sh diag-stamp.sh fix-stamp.sh

echo "=== staged (should be 18 files: 14 patches + 4 tooling) ==="
git diff --cached --name-only
echo "staged count: $(git diff --cached --name-only | wc -l)"

echo "=== sanity: nothing submodule/log/scratch staged ==="
git diff --cached --name-only | grep -E 'third_party/|\.log|scratch-161|stage-162|pprpack|pre-stage-downloads|prefetch-deps' && echo "UNEXPECTED STAGE" || echo "clean"

cat > /tmp/k1commit.msg <<'MSG'
patches: add 0095-0109 patch stack and build/ops tooling

Patch stack applied to third_party/llama.cpp (base d2bceda3d):
- 0095-0099, 0101-0106: system-prompt cache (persist/pretail/always/
  draft-KV fingerprint/LRU/anchors/mtmd/review-fixes) and anthropic
  billing-header strip/parts
- 0107: QSA NVMe KV-block LRU
- 0108: hybrid-idx compact state
- 0109: vulkan read IQ1/IQ2/IQ3 grid tables from a storage buffer
  (upstream 04586184c; k1 - sustained/warm decode +17.5%)

Tooling:
- build-rw.sh: incremental app build
- cmp-patches.sh: compare apply-patches stamp vs on-disk patch hashes
- diag-stamp.sh: dump apply-patches stamp state
- fix-stamp.sh: rebuild the stamp for the current tree state

Submodule refs unchanged: third_party/llama.cpp stays at d2bceda3d
(fetchable from ggml-org/llama.cpp).
MSG

git commit -F /tmp/k1commit.msg
echo "=== new HEAD ==="
git rev-parse HEAD
git log --oneline -1
