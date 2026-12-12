$ErrorActionPreference = 'Continue'
Set-Location D:\AIProjects\PS5LM
Write-Output "=== k4 gate start: $((Get-Date).ToUniversalTime().ToString('o')) ==="
Write-Output '--- battery reg,prefill ---'
node battery-159.js k4g reg,prefill
Write-Output '--- screen fresh (k4g) ---'
node depth-proper.js k4g --screen
Write-Output '--- screen warm (k4g-warm, immediate) ---'
node depth-proper.js k4g-warm --screen
Write-Output "=== k4 gate end: $((Get-Date).ToUniversalTime().ToString('o')) ==="
