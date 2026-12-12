#!/usr/bin/env bash
set -euo pipefail
mkdir -p /mnt/d/AIProjects/PS5LM/deploy-k5
cp /home/skylar/PS5LM/build/app-ps5/title/PPSA99575/eboot.bin /mnt/d/AIProjects/PS5LM/deploy-k5/eboot.bin
echo "staged k5 eboot -> D:\\AIProjects\\PS5LM\\deploy-k5\\eboot.bin"
sha256sum /mnt/d/AIProjects/PS5LM/deploy-k5/eboot.bin
stat -c '%s bytes' /mnt/d/AIProjects/PS5LM/deploy-k5/eboot.bin