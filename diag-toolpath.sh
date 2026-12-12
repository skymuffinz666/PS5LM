#!/usr/bin/env bash
set -uo pipefail
cd /home/skylar/PS5LM/third_party/llama.cpp/tools/server
echo "=== tools handler registration / path ==="
grep -n 'server_tools\|tools_handler\|"/tools\|api_prefix + "/tools' server.cpp server-http.cpp server-tools.h 2>/dev/null | head -15
echo
echo "=== where handle_get/handle_post get attached (class name) ==="
grep -n 'class server_tools\|struct server_tools\|server_tools_res' server-tools.h server-tools.cpp 2>/dev/null | head -8
