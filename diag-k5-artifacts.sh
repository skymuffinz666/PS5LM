#!/usr/bin/env bash
set -uo pipefail
echo "=== current build outputs (bin + elf) ==="
for f in /home/skylar/PS5LM/build/app-ps5/eboot.elf /home/skylar/PS5LM/build/app-ps5/title/PPSA99575/eboot.bin; do
  if [ -f "$f" ]; then ls -la "$f"; sha256sum "$f" | cut -c1-16; fi
done
echo "=== k5-snapshot full listing ==="
ls -laR /home/skylar/kernel/k5-snapshot/ 2>/dev/null | head -40
echo "=== ~/kernel full listing ==="
ls -la /home/skylar/kernel/ 2>/dev/null
echo "=== find all eboot-ish files anywhere under /home/skylar ==="
find /home/skylar -maxdepth 4 \( -name 'eboot*.bin' -o -name 'eboot*.elf' -o -name '*.eboot' \) 2>/dev/null | while read -r f; do
  s=$(sha256sum "$f" 2>/dev/null | cut -c1-8); sz=$(stat -c%s "$f" 2>/dev/null)
  echo "$s  $sz  $f"
done
echo "=== k1 eboot f308a502 / k5 eboot b7af5307 anywhere? ==="
find /home/skylar -maxdepth 5 \( -name '*f308a502*' -o -name '*b7af5307*' -o -name '*k1*eboot*' -o -name '*k5*eboot*' \) 2>/dev/null | head -20
echo "=== result.json ==="
cat /home/skylar/PS5LM/build/app-ps5/result.json 2>/dev/null | head -30
find /home/skylar/PS5LM/build -maxdepth 3 -name '*.json' -newermt '2026-12-11' 2>/dev/null | head