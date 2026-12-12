#!/usr/bin/env bash
cd /home/skylar/PS5LM/third_party/llama.cpp
for c in ae81d7f09 04586184c b11253a1d 7d58ebd90 e5cd6e34b; do
    echo "===== $c ====="
    git log -1 --format='%ci %s' "$c"
    git show --stat --format='' "$c" | tail -15
    echo
done
