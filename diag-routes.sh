#!/usr/bin/env bash
set -uo pipefail
cd /home/skylar/PS5LM/third_party/llama.cpp/tools/server
echo "=== routes in server-http.cpp ==="
grep -n 'endpoints.set\|"/[a-z]' server-http.cpp | head -40
echo
echo "=== x-resp-type usage ==="
grep -rn 'x-resp-type\|resp_type' server-http.cpp server-chat.cpp server-tools.cpp server-task.cpp 2>/dev/null | head -10
echo
echo "=== tool-call endpoints (direct, no model?) ==="
grep -rn 'tools/call\|tool_call\|/tools' server-http.cpp | head -10
