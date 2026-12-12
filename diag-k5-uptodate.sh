#!/usr/bin/env bash
set -uo pipefail
cd /home/skylar/PS5LM/build/app-ps5/llama
echo "=== ninja dry-run: any pending work? ==="
ninja -n 2>&1 | tail -20
echo "exit: $?"
echo
echo "=== any tree source files NEWER than the 22:26:07 eboot? ==="
find /home/skylar/PS5LM/third_party/llama.cpp/ggml /home/skylar/PS5LM/third_party/llama.cpp/src /home/skylar/PS5LM/third_party/llama.cpp/common /home/skylar/PS5LM/third_party/llama.cpp/tools -newer /home/skylar/PS5LM/build/app-ps5/title/PPSA99575/eboot.bin \( -name '*.cpp' -o -name '*.c' -o -name '*.h' -o -name '*.glsl' -o -name '*.comp' -o -name '*.hpp' \) 2>/dev/null | head -20
echo "(end newer-files list)"
echo
echo "=== confirm eboot.bin identity (the k5 candidate) ==="
sha256sum /home/skylar/PS5LM/build/app-ps5/title/PPSA99575/eboot.bin
stat -c '%s bytes  mtime=%y' /home/skylar/PS5LM/build/app-ps5/title/PPSA99575/eboot.bin