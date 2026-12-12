#!/usr/bin/env bash
set -uo pipefail
cd /home/skylar/PS5LM/third_party/llama.cpp
gd=$(git rev-parse --absolute-git-dir)
stamp="$gd/ps5lm-patches"
echo "=== current stamp file (line 1 = state hash) ==="
head -3 "$stamp" 2>/dev/null
echo "patches listed: $(tail -n +2 "$stamp" 2>/dev/null | wc -l)"
echo
echo "=== what fix-stamp.sh WOULD compute now (current tree state hash) ==="
cur=$({ git status --porcelain; git diff; } | git hash-object --stdin)
echo "current tree state hash: $cur"
echo "stamp line 1:            $(head -1 "$stamp" 2>/dev/null)"
if [ "$cur" = "$(head -1 "$stamp" 2>/dev/null)" ]; then echo "=> STAMP IS CURRENT (22:26 build embedded correct k5 state)"; else echo "=> STAMP IS STALE (needs fix-stamp.sh)"; fi
echo
echo "=== how is the stamp consumed? (CMake / build refs to ps5lm-patches) ==="
grep -rn 'ps5lm-patches\|ps5lm_patches' /home/skylar/PS5LM/third_party/llama.cpp/CMakeLists.txt /home/skylar/PS5LM/third_party/llama.cpp/*/CMakeLists.txt /home/skylar/PS5LM/scripts/*.sh /home/skylar/PS5LM/CMakeLists.txt 2>/dev/null | head
echo
echo "=== is the stamp string embedded in the 22:26 eboot? (search for the state hash prefix) ==="
# check if any recent state-hash prefix appears as ascii in the built binary
head -c 12 "$stamp" 2>/dev/null
echo
grep -c "$(head -c 20 "$stamp" 2>/dev/null | tr -d '\n')" /home/skylar/PS5LM/build/app-ps5/title/PPSA99575/eboot.bin 2>/dev/null || echo "grep -c on binary: $?"