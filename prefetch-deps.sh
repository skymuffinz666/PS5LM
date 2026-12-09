#!/usr/bin/env bash
# Pre-fetch the three pinned dependency repos exactly as scripts/test-native-build.sh
# does (fetch_pinned), so they are ready and inspectable before the build runs.
set -euo pipefail
mkdir -p "$HOME/PS5LM/.deps/native-ci-src"
cd "$HOME/PS5LM/.deps/native-ci-src"
mkdir -p PS5_Vulkan PS5_PayloadSDK PS5_Mesa

git -C PS5_Vulkan init -q
timeout 600 git -C PS5_Vulkan fetch --depth 1 https://github.com/mihawk-99/PS5_Vulkan.git f410e67a0241b3e8edcdbcd2a9b285dfc4a412ed
git -C PS5_Vulkan checkout -q --detach FETCH_HEAD

git -C PS5_PayloadSDK init -q
timeout 600 git -C PS5_PayloadSDK fetch --depth 1 https://github.com/mihawk-99/PS5_PayloadSDK.git b83202be73e930050e00de0f1b4d9ec46c0391bf
git -C PS5_PayloadSDK checkout -q --detach FETCH_HEAD

git -C PS5_Mesa init -q
timeout 900 git -C PS5_Mesa fetch --depth 1 https://github.com/mihawk-99/PS5_Mesa.git 1ba9874f478657ccf6da72ce55f0260164cc0bd0
git -C PS5_Mesa checkout -q --detach FETCH_HEAD

for d in PS5_Vulkan PS5_PayloadSDK PS5_Mesa; do
    echo "$d $(git -C "$d" rev-parse HEAD)"
done
