param([ValidateSet('1','8')][string]$Spin = '1')
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$label = "iso-spin$Spin"
$saved = Join-Path $PSScriptRoot "bench\$label-original.txt"
$trial = Join-Path $PSScriptRoot "bench\$label-trial.txt"
curl.exe --noproxy '*' -fsS 'http://192.168.1.44:8888/api/text?path=%2Fdata%2FPS5LM%2Fenv.txt' -o $saved
if ($LASTEXITCODE -or (Get-FileHash $saved).Hash -ne (Get-FileHash env-readback.txt).Hash) { throw 'Unexpected ISO environment' }
[IO.File]::WriteAllText($trial,"LLAMA_COMPACT_KPOOL=1`nGGML_VK_FENCE_SPIN_ITERS=$Spin`n`n")
function RestartChecked($name) {
    powershell -NoProfile -ExecutionPolicy Bypass -File .\restart-app.ps1 -Label $name
    if ($LASTEXITCODE) { throw "$name restart failed" }
    $boot = Get-Content -Raw "app-$name-boot.log"
    if ($boot -notmatch 'memory when ready:.{0,60}pool free ([\d.]+) GiB' -or [double]$Matches[1] -lt 0.75) { throw 'Memory gate failed' }
    Write-Output "Ready free: $($Matches[1]) GiB"
    if ($name -eq $label -and $boot -notmatch "env GGML_VK_FENCE_SPIN_ITERS=$Spin") { throw 'Spin setting not confirmed' }
}
try {
    & .\push-env.ps1 -LocalFile $trial
    RestartChecked $label
    node battery-159.js $label reg,prefill
    if ($LASTEXITCODE -or (Get-Content -Raw "bench/battery-159-$label.json" | ConvertFrom-Json).reg.status -ne 'passed') { throw 'Battery failed' }
    node depth-proper.js $label --screen
    if ($LASTEXITCODE) { throw 'Decode screen failed' }
} finally {
    & .\push-env.ps1 -LocalFile $saved
    RestartChecked "$label-restored"
}
