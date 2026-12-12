#!/usr/bin/env bash
cd /home/skylar/PS5LM || exit 1
echo "top-level patches: $(ls patches/*.patch | wc -l)"
echo "fleet patches: $(ls patches/fleet/*.patch | wc -l)"
STAMP="$(git -C third_party/llama.cpp rev-parse --absolute-git-dir)/ps5lm-patches"
echo "stamp patch hashes: $(($(wc -l < "$STAMP") - 1))"
echo "=== first/last few top-level by sort ==="
ls patches/*.patch | sort | head -3
echo "..."
ls patches/*.patch | sort | tail -3
