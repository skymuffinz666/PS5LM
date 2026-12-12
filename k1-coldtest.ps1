# k1-coldtest: restore k1 prod (deploy) then run battery reg COLD (right after boot+smoke).
# Mirrors the exact conditions under which k4 produced tools=null, to confirm k4-specificity.
$ErrorActionPreference = 'Continue'
Set-Location D:\AIProjects\PS5LM
Write-Output '=== phase A: deploy k1 (prod restore) ==='
& powershell -ExecutionPolicy Bypass -File D:\AIProjects\PS5LM\deploy-162.ps1 -EbootLocal D:\AIProjects\PS5LM\deploy-162\eboot-k1.bin -ExpectedSha f308a5028814112d1474f0c7acd1fbe38cb9c31c52d3574623250da07f3af816 -Execute
Write-Output '=== phase B: cold battery reg (right after deploy+smoke) ==='
node battery-159.js k1cold reg
Write-Output '=== phase C: cold toolcall detail x3 (diag-toolcall) ==='
node diag-toolcall.js 3
Write-Output '=== k1-coldtest done ==='
