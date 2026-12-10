#!/bin/bash
cd /home/skylar/PS5LM || exit 1
echo '===== env.txt handling in app ====='
grep -rn -B3 -A25 'env\.txt' ps5/app/*.c ps5/app/*.cpp ps5/app/*.h 2>/dev/null | head -80
