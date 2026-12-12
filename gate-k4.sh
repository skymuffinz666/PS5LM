#!/usr/bin/env bash
# k4 clean gate: battery(reg+prefill) -> screen fresh -> screen warm. Sequential, logged.
set -uo pipefail
cd /mnt/d/AIProjects/PS5LM
echo "=== k4 gate start: $(date -u) ==="
echo "--- battery reg,prefill ---"
node battery-159.js k4g reg,prefill
echo "--- screen fresh (k4g) ---"
node depth-proper.js k4g --screen
echo "--- screen warm (k4g-warm, immediate) ---"
node depth-proper.js k4g-warm --screen
echo "=== k4 gate end: $(date -u) ==="
