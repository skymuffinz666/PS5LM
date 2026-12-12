#!/usr/bin/env bash
set -uo pipefail
echo "=== build-k1.log: which hashes appear? ==="
grep -n 'b7af5307\|30b0804b\|f308a502\|sha256\|eboot.bin' /home/skylar/build-k1.log 2>/dev/null | head -20
echo "--- head/tail of build-k1.log ---"
head -8 /home/skylar/build-k1.log 2>/dev/null
echo "..."
tail -12 /home/skylar/build-k1.log 2>/dev/null
echo
echo "=== find fix-stamp.sh anywhere ==="
find /home/skylar/PS5LM /home/skylar -maxdepth 3 -name 'fix-stamp*' 2>/dev/null | head
echo
echo "=== stamp mechanism: grep for STAMP / build stamp in build scripts ==="
grep -rln 'STAMP\|stamp' /home/skylar/PS5LM/scripts/*.sh 2>/dev/null | head
grep -rn 'stamp' /home/skylar/PS5LM/scripts/build-app.sh 2>/dev/null | head -10
echo
echo "=== any build logs mentioning k5 or 105486848 ==="
grep -rln 'k5\|105486848\|b7af5307' /home/skylar/*.log /home/skylar/PS5LM/*.log 2>/dev/null | head
echo
echo "=== shell history for the k5 build + stamp commands ==="
grep -n 'k5\|fix-stamp\|build-app\|b7af5307' /home/skylar/.bash_history 2>/dev/null | tail -30