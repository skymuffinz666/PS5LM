#!/usr/bin/env bash
set -uo pipefail
echo "=== final prod check ==="
code=$(curl -s --noproxy '*' -o /dev/null -w '%{http_code}' --max-time 8 http://192.168.1.44:8081/health)
echo "health=$code"
echo "--- quit-file residue check (should be none) ---"
curl -s --noproxy '*' --max-time 8 -G 'http://192.168.1.44:8888/api/list' --data-urlencode 'path=/data/PS5LM' 2>/dev/null | tr ',' '\n' | grep -ai 'quit' || echo "  (no quit file - good)"
echo "--- pool free @ready (last memory line) ---"
curl -s --noproxy '*' --max-time 10 -G 'http://192.168.1.44:8888/api/text' --data-urlencode 'path=/data/PS5LM/app.log' 2>/dev/null | grep -a 'memory when ready' | tail -1 | grep -oaE 'pool free [0-9.]+ GiB' | head -1
echo "--- git state (ops repo + fork submodule) ---"
echo "ops repo HEAD: $(git -C /mnt/d/AIProjects/PS5LM rev-parse --short HEAD)"
echo "submodule HEAD: $(git -C /home/skylar/PS5LM/third_party/llama.cpp rev-parse --short HEAD)"
echo "submodule tree state: $({ git -C /home/skylar/PS5LM/third_party/llama.cpp status --porcelain; git -C /home/skylar/PS5LM/third_party/llama.cpp diff; } | git hash-object --stdin)"
