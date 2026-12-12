#!/usr/bin/env bash
set -e
cd /home/skylar/ps5lm-tools || exit 1
mkdir -p ppr-probe && cd ppr-probe
echo '=== download donor pkg + keys from LibProsperoPKG ==='
base=https://raw.githubusercontent.com/drakmor/LibProsperoPKG/main
curl -fsSL "$base/src/HomebrewTest/UP9000-PPSA99099_00-PROSPERO00000000-A0100-V0100.pkg" -o donor.pkg
curl -fsSL "$base/src/LibProsperoPkg/Keys/Data/pkg_meta_rsa_key.pem" -o pkg_meta_rsa_key.pem
curl -fsSL "$base/src/LibProsperoPkg/Keys/Data/mount_image.bin" -o mount_image.bin
ls -la donor.pkg pkg_meta_rsa_key.pem mount_image.bin
echo
echo '=== donor FIH magic check (must be 7f 46 49 48 = \x7fFIH) ==='
xxd donor.pkg | head -2
echo
echo '=== pem header ==='
head -3 pkg_meta_rsa_key.pem
echo
echo '=== extract RSA modulus from pem (openssl) ==='
if openssl pkey -pubin -in pkg_meta_rsa_key.pem -noout -text 2>/dev/null | head -1; then :; fi
openssl rsa -in pkg_meta_rsa_key.pem -noout -modulus 2>/dev/null | head -c 80; echo " ...(truncated)"
echo
echo '=== mount_image.bin first 16 bytes ==='
xxd mount_image.bin | head -1
