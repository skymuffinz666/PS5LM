#!/usr/bin/env bash
set -e
cd /home/skylar/ps5lm-tools/ppr-probe || exit 1
echo '=== rebuild pprpack (patched) ==='
make -C /home/skylar/PS5LM/tools/pprpack clean >/dev/null 2>&1 || true
make -C /home/skylar/PS5LM/tools/pprpack 2>&1 | tail -5
echo
echo '=== pack minimal test pkg with HomebrewTest donor ==='
rm -f test.pkg
/home/skylar/PS5LM/tools/pprpack/pprpack pack --src src --out test.pkg --donor donor.pkg --modulus MOD.hex --threads 4 2>&1 | tail -25
echo
echo '=== verify output ==='
if [ -f test.pkg ]; then
  ls -la test.pkg
  echo "FIH magic: $(xxd test.pkg | head -1)"
  echo "size: $(stat -c%s test.pkg)"
else
  echo "NO OUTPUT PKG"
fi
