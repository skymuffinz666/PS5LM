#!/usr/bin/env bash
echo '=== search SDK + repo + home for a modulus hex / RSA-3072 pkg constant ==='
for d in /home/skylar/PS5LM /home/skylar/.deps /home/skylar/ps5lm-tools; do
  [ -d "$d" ] || continue
  find "$d" -maxdepth 6 \( -iname '*modulus*' -o -iname '*.hex' -o -iname '*rsa*3072*' -o -iname '*mod*.txt' \) 2>/dev/null | grep -v -E 'node_modules|\.git/' | head -20
done
echo '--- grep repo+SDK for a long hex string (768 chars) or "modulus" ---'
grep -rln -E "modulus|MOD_HEX|rsa3072|pkg.*sign.*key" /home/skylar/PS5LM/scripts /home/skylar/PS5LM/docs /home/skylar/PS5LM/tools 2>/dev/null | head
echo
echo '=== PS5 Payload SDK location + any pkg-signing modulus there ==='
ls -d /home/skylar/.deps/*sdk* /home/skylar/.deps/*SDK* /opt/*sdk* 2>/dev/null | head
find /home/skylar/.deps -maxdepth 4 -iname '*.hex' 2>/dev/null | head
echo
echo '=== pprpack.c: how is the modulus used / is there a default? (lines 1220-1240, 2100-2120) ==='
sed -n '1220,1240p' /home/skylar/PS5LM/tools/pprpack/pprpack.c
echo '...'
sed -n '2100,2120p' /home/skylar/PS5LM/tools/pprpack/pprpack.c
