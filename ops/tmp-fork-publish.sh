#!/usr/bin/env bash
# tmp-fork-publish.sh - curated fork publication on top of 9f29b8a.
# Copies the portable IQ3 campaign deltas from the Windows working repo into
# a detached worktree, inserts the findings digest, commits and pushes main.
set -eu
cd /home/skylar/PS5LM
W=/mnt/d/AIProjects/PS5LM
PUB=/tmp/forkpub
rm -rf "$PUB"
git worktree prune
git worktree add --detach "$PUB" 9f29b8a >/dev/null
cd "$PUB"

# Tooling updates (IQ3 wiring + monitor) - verbatim copies.
cp "$W/ops/apr-ppr/Pack.cs" "$W/ops/apr-ppr/console.mjs" "$W/ops/apr-ppr/prod.mjs" \
   "$W/ops/apr-ppr/model-build.sh" "$W/ops/apr-ppr/watch.mjs" ops/apr-ppr/
# README: Windows content, fork link form for docs/APR-DMA.md.
sed 's|\.\./\.\./APR-DMA\.md|../../docs/APR-DMA.md|g' "$W/ops/apr-ppr/README.md" > ops/apr-ppr/README.md
# Root-level tools and monitor.
cp "$W/ps5lm-watch.bat" "$W/gate-iq3-pair.js" .
# Fixtures the published battery/preflight tools need.
cp "$W/test-391.json" "$W/test-toolcall.json" "$W/test-vision-request.json" .
# Campaign receipts (digests only; no GGUF/PKG, no private logs).
mkdir -p deploy-162/apr-model-02 apr-model-03
cp "$W/deploy-162/apr-model-02/shards.json" deploy-162/apr-model-02/
cp "$W/apr-model-03/shards.json" "$W/apr-model-03/verified.json" \
   "$W/apr-model-03/installed-metadata.json" apr-model-03/
# Findings digest: insert the IQ3 section above the Production section.
sed 's/\r$//' "$W/ops/tmp-iq3-dma-section-fork.md" > /tmp/iq3sec.md
awk '/^## Production: Huihui APR/{if(!d){while((getline l < "/tmp/iq3sec.md")>0) print l; print ""; d=1}} {print}' \
  docs/APR-DMA.md > /tmp/dma.md && mv /tmp/dma.md docs/APR-DMA.md

git add -A
echo ===STAGED===
git status --porcelain
git commit -q -m "docs: publish IQ3 quant campaign verdict, gate tooling and monitor"
git log --oneline -2
PUSH_SHA=$(git rev-parse HEAD)
echo "PUSH_SHA=$PUSH_SHA"
git push fork HEAD:main
echo ===REMOTE===
git ls-remote fork main
cd /home/skylar/PS5LM
git worktree remove "$PUB"
git worktree prune
echo PUBLISH_DONE
