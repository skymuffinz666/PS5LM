#!/usr/bin/env bash
set -u
p=/home/skylar/kernel/k1-iq2-gridtables.patch
# locate the deleted iq2xxs_grid_const block
start=$(grep -n 'iq2xxs_grid_const = {' "$p" | head -1 | cut -d: -f1)
echo "start_line=$start"
# find the closing '};' after start
end=$(awk -v s="$start" 'NR>=s && /^-};/{print NR; exit}' "$p")
echo "end_line=$end"
# extract deleted lines, strip leading '-'
sed -n "${start},${end}p" "$p" | sed 's/^-//' > /home/skylar/iq2xxs_grid_const.glsl
echo "extracted lines=$(wc -l < /home/skylar/iq2xxs_grid_const.glsl)"
echo "=== head ==="; head -3 /home/skylar/iq2xxs_grid_const.glsl
echo "=== tail ==="; tail -3 /home/skylar/iq2xxs_grid_const.glsl
