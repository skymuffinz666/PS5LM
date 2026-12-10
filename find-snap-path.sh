#!/usr/bin/env bash
cd ~/PS5LM
echo '--- snapshot/persist paths referenced by 0096/0097/0098 ---'
grep -hoE '"[^"]{4,80}"' patches/0096-system-cache-persist.patch patches/0097-sys-cache-pretail.patch patches/0098-sys-cache-always.patch \
  | grep -iE 'cache|ckpt|chk|seq|persist|snap|/data|prefix' | sort -u | head -25
