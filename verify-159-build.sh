#!/usr/bin/env bash
set -uo pipefail
cd ~/PS5LM/third_party/llama.cpp
echo '--- apply-patches stamp (lines = 1 state + N applied hashes) ---'
wc -l < "$(git rev-parse --absolute-git-dir)/ps5lm-patches"
echo '--- do the new patch symbols exist in the tree? ---'
grep -rl 'first_user_message_pos' tools/ common/ src/ 2>/dev/null | head -5
echo '--- distinctive log strings from 0095-0098 ---'
grep -h 'SYS_LOG\|log_info\|printf' ../../patches/0096-system-cache-persist.patch 2>/dev/null | grep -o '"[^"]\{12,60\}"' | head -6
echo '--- search those strings in the built eboot ---'
EB=~/PS5LM/build/app-ps5/title/PPSA99575/eboot.bin
for s in 'system prefix' 'sys-cache' 'prefix checkpoint' 'first_user_message_pos'; do
  n=$(strings -a "$EB" | grep -ci "$s" || true)
  echo "  eboot hits for '$s': $n"
done
echo '--- result.json build info ---'
find ~/PS5LM/build -maxdepth 3 -name 'result.json' -printf '%T@ %p\n' 2>/dev/null | sort -rn | head -2
