#!/usr/bin/env bash
set -euo pipefail
cd /home/skylar/PS5LM || exit 1
echo "=== parent of new commit (should be d1d43da = remote tip) ==="
git rev-parse HEAD~1
echo "=== submodule ref at HEAD (must be d2bceda3d...) ==="
git ls-tree HEAD third_party/llama.cpp
echo "=== does the commit touch any submodule? (expect none) ==="
git show --stat --oneline HEAD | grep -E 'llama.cpp|ftpsrv' && echo "SUBMODULE TOUCHED" || echo "no submodule in commit"
echo "=== files in commit ==="
git show --name-only --oneline HEAD | tail -n +2 | wc -l
echo "=== ahead/behind vs fork/main ==="
git rev-list --left-right --count fork/main...HEAD 2>/dev/null || echo "no fork/main ref yet"
