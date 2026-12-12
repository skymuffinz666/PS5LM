#!/usr/bin/env bash
set -u
cd /home/skylar/PS5LM || exit 1
LL=third_party/llama.cpp
STAMP="$(git -C "$LL" rev-parse --absolute-git-dir)/ps5lm-patches"
echo "stamp: $STAMP"
echo "stamp lines: $(wc -l < "$STAMP")  (1 state + $(( $(wc -l < "$STAMP") - 1 )) hashes)"
echo "patch count on disk: $(ls patches/*.patch | wc -l) top + $(ls patches/fleet/*.patch | wc -l) fleet = $(( $(ls patches/*.patch | wc -l) + $(ls patches/fleet/*.patch | wc -l) ))"
kh=$(git hash-object patches/0109-vulkan-iq-gridtables-storage-buffer.patch)
echo "k1 hash: $kh"
if grep -qx "$kh" "$STAMP"; then echo "k1 IN stamp"; else echo "k1 NOT in stamp"; fi
echo "--- k1 applied to working tree? (storage-buffer read in types.glsl, expect 1) ---"
grep -c 'iq_grid\[IQ2XXS_GRID_OFFSET' "$LL/ggml/src/ggml-vulkan/vulkan-shaders/types.glsl"
echo "--- old grid const gone? (expect 0) ---"
grep -c 'iq2xxs_grid_const' "$LL/ggml/src/ggml-vulkan/vulkan-shaders/types.glsl"
echo "--- submodule dirty file count ---"
git -C "$LL" status --porcelain | wc -l
