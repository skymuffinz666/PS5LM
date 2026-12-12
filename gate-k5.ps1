$ErrorActionPreference = 'Continue'
Set-Location D:\AIProjects\PS5LM
Write-Output "=== k5 gate start: $((Get-Date).ToUniversalTime().ToString('o')) ==="
Write-Output '--- battery reg,prefill (k5) ---'
node battery-159.js k5 reg,prefill
Write-Output '--- screen fresh (k5) ---'
node depth-proper.js k5 --screen
Write-Output '--- screen warm (k5-warm, immediate) ---'
node depth-proper.js k5-warm --screen
Write-Output "=== k5 gate end: $((Get-Date).ToUniversalTime().ToString('o')) ==="