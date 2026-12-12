#!/usr/bin/env bash
set -e
cd /home/skylar/ps5lm-tools/ppr-probe || exit 1
echo '=== extract PKG-metadata modulus (384 B) as hex -> MOD.hex ==='
# openssl prints Modulus=<768 hex>; strip the label + any wrapping
openssl rsa -in pkg_meta_rsa_key.pem -noout -modulus 2>/dev/null | sed 's/^Modulus=//' | tr -d '\n' > MOD.hex
echo "MOD.hex length: $(wc -c < MOD.hex) hex chars (expect 768)"
echo "first 32 hex: $(head -c 32 MOD.hex)"
echo "expect prefix: AB1DBD4339493316A35C404E2C2297B8"
echo
echo '=== exponent check (pprpack hardcodes 65537) ==='
openssl rsa -in pkg_meta_rsa_key.pem -noout -text 2>/dev/null | grep -A1 -i "publicExponent\|Exponent" | head -3
echo
echo '=== verify pprpack load_modulus_hex accepts it (dry: build minimal pkg) ==='
# minimal src tree
rm -rf src && mkdir -p src/sce_sys
# dummy eboot (real eboot is 105MB; use a small placeholder for the toolchain test)
head -c 4096 /dev/urandom > src/eboot.bin
printf '{"titleId":"PPSA99575"}' > src/sce_sys/param.json
# icon0.png minimal (1x1 png)
printf '\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\nIDATx\x9cc\x00\x01\x00\x00\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82' > src/sce_sys/icon0.png
ls -laR src
echo
echo '=== run pprpack pack ==='
/home/skylar/PS5LM/tools/pprpack/pprpack pack --src src --out test.pkg --donor donor.pkg --modulus MOD.hex --threads 4 2>&1 | tail -25
echo
echo '=== verify output pkg ==='
ls -la test.pkg 2>/dev/null && xxd test.pkg | head -2
