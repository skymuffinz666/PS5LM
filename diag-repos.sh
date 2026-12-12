#!/usr/bin/env bash
set -uo pipefail
echo "=== is /home/skylar/PS5LM a symlink? ==="
readlink -f /home/skylar/PS5LM 2>/dev/null; ls -ld /home/skylar/PS5LM
echo "=== WSL tree: /home/skylar/PS5LM ==="
if git -C /home/skylar/PS5LM rev-parse --show-toplevel >/dev/null 2>&1; then
  echo "toplevel: $(git -C /home/skylar/PS5LM rev-parse --show-toplevel)"
  echo "branch: $(git -C /home/skylar/PS5LM branch --show-current 2>/dev/null || echo detached)"
  echo "remote:"; git -C /home/skylar/PS5LM remote -v 2>/dev/null | head -4
  echo "HEAD: $(git -C /home/skylar/PS5LM rev-parse --short HEAD)"
else
  echo "NOT a git repo at top level"
fi
echo "=== submodule /home/skylar/PS5LM/third_party/llama.cpp ==="
echo "HEAD: $(git -C /home/skylar/PS5LM/third_party/llama.cpp rev-parse --short HEAD 2>/dev/null)"
echo "=== Windows tree: /mnt/d/AIProjects/PS5LM ==="
if git -C /mnt/d/AIProjects/PS5LM rev-parse --show-toplevel >/dev/null 2>&1; then
  echo "toplevel: $(git -C /mnt/d/AIProjects/PS5LM rev-parse --show-toplevel)"
  echo "branch: $(git -C /mnt/d/AIProjects/PS5LM branch --show-current 2>/dev/null || echo detached)"
  echo "remote:"; git -C /mnt/d/AIProjects/PS5LM remote -v 2>/dev/null | head -6
  echo "HEAD: $(git -C /mnt/d/AIProjects/PS5LM rev-parse --short HEAD)"
  echo "--- status (short, first 25) ---"
  git -C /mnt/d/AIProjects/PS5LM status --short 2>/dev/null | head -25
  echo "--- is upstream-watch.md tracked? ---"
  git -C /mnt/d/AIProjects/PS5LM ls-files --error-unmatch upstream-watch.md >/dev/null 2>&1 && echo "tracked" || echo "NOT tracked"
else
  echo "NOT a git repo"
fi
