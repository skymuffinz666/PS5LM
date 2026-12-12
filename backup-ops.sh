#!/usr/bin/env bash
set -euo pipefail
cd /mnt/d/AIProjects/PS5LM || exit 1

# commit today's sync tooling so the backup is complete
git add check-stamp.sh commit-fork.sh count-patches.sh fork-status.sh \
        investigate.sh ops-status.sh prepush-check.sh push-fork.sh \
        read-tooling.sh verify-k1.sh
git commit -m "ops: GitHub-sync tooling for k1 patch promotion

verify-k1 (clean-checkout apply), check-stamp/fix-stamp (stamp refresh),
commit-fork/prepush-check/push-fork (selective fork commit+push), plus
status/investigate helpers. Ops repo stays local-only (no remote)."
echo "=== ops HEAD now ==="
git log --oneline -1

# private backup location, outside both repos
BK=/mnt/d/AIProjects/ps5lm-ops-backups
mkdir -p "$BK"
NAME=ps5lm-ops-2026-12-11.bundle
echo "=== creating bundle $BK/$NAME ==="
git bundle create "$BK/$NAME" --all
echo "=== verify bundle ==="
git bundle verify "$BK/$NAME"
echo "=== bundle size ==="
ls -la "$BK/$NAME"
echo "=== bundle contains (refs) ==="
git bundle list-heads "$BK/$NAME"
