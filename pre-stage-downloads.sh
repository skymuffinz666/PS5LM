#!/usr/bin/env bash
# Pre-stage the hash-verified downloads the build scripts fetch under timeouts,
# so the build run itself only verifies hashes it already has.
# Every hash below is taken from the repository's own scripts (not invented).
set -euo pipefail
home="$HOME/PS5LM"
vk="$home/.deps/native-ci-src/PS5_Vulkan"
native="$vk/.deps/native"
mkdir -p "$native/zlib" "$native" "$home/.deps"

# 1. zlib 1.3.2 (hash from scripts/test-native-build.sh, fetched from GitHub releases first)
zlib="$native/zlib/zlib-1.3.2.tar.gz"
if [[ ! -f "$zlib" ]]; then
    wget -q --tries=3 -O "$zlib.download" \
        https://github.com/madler/zlib/releases/download/v1.3.2/zlib-1.3.2.tar.gz
    echo "bb329a0a2cd0274d05519d61c667c062e06990d72e125ee2dfa8de64f0119d16  $zlib.download" | sha256sum --check --strict --quiet
    mv "$zlib.download" "$zlib"
fi
echo "zlib ok: $(sha256sum "$zlib" | cut -d' ' -f1)"

# 2. ps5-payload-sdk v0.42 release zip (hash from PS5_PayloadSDK/platform/tools/setup-sdk.sh)
sdkzip="$native/ps5-payload-sdk.zip"
if [[ ! -f "$sdkzip" ]]; then
    wget -q --tries=3 -O "$sdkzip.download" \
        https://github.com/ps5-payload-dev/sdk/releases/download/v0.42/ps5-payload-sdk.zip
    echo "8cfbc7cd5811e719eb4f0c47eea668d3dc7b40bc8ab11c4a5031d40c23ec02da  $sdkzip.download" | sha256sum --check --strict --quiet
    mv "$sdkzip.download" "$sdkzip"
fi
echo "payload-sdk ok: $(sha256sum "$sdkzip" | cut -d' ' -f1)"

# 3. ps5-exporter v0.2.0 (hash from scripts/build-app.sh)
exporter="$home/.deps/ps5-exporter-0.2.0.elf"
if [[ ! -f "$exporter" ]]; then
    curl -sSfL --retry 3 -o "$exporter.part" \
        https://github.com/Marice/ps5-exporter/releases/download/v0.2.0/ps5-exporter.elf
    echo "0d19f7a293eeb30178ba562a3712abfdc50f6b6ebbe180ceaad92dc557948ba8  $exporter.part" | sha256sum --check --strict --quiet
    mv "$exporter.part" "$exporter"
fi
echo "ps5-exporter ok: $(sha256sum "$exporter" | cut -d' ' -f1)"

# 4. ps5-opengl SDK 1.0.0 repack (hash from scripts/test-native-build.sh),
#    extracted exactly where the script expects it.
gl="$home/third_party/ps5-homebrew-ui/.deps/ps5-opengl"
if [[ ! -f "$gl/ps5-opengl-sdk-1.0.0/sdk/manifest.sha256" ]]; then
    mkdir -p "$gl"
    curl -fL --retry 3 --max-time 600 \
        https://github.com/cobanov/PS5LM/releases/download/deps-ps5-opengl-1.0.0/ps5-opengl-sdk-1.0.0.tar.gz \
        -o "$gl/ps5-opengl-sdk-1.0.0.tar.gz.part"
    echo "a3ce70a1d3278a2367c3135f034d4925dc85cc4bda30916f44aa474d37241053  $gl/ps5-opengl-sdk-1.0.0.tar.gz.part" | sha256sum --check --status
    tar -xzf "$gl/ps5-opengl-sdk-1.0.0.tar.gz.part" -C "$gl"
    rm -f "$gl/ps5-opengl-sdk-1.0.0.tar.gz.part"
fi
[[ -f "$gl/ps5-opengl-sdk-1.0.0/sdk/manifest.sha256" ]]
echo "ps5-opengl ok: $(sha256sum "$gl/ps5-opengl-sdk-1.0.0/sdk/manifest.sha256" | cut -d' ' -f1)"

echo "ALL-PRECHECKS-DONE"
