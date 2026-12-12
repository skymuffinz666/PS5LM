$ErrorActionPreference = 'Stop'
$base = 'http://192.168.1.44:8888'
$api  = 'http://192.168.1.44:8081'

# --- phase 1: quit (app is up but llama_server is dead; must fully quit) ---
Write-Output '=== phase 1: quit request ==='
& curl.exe --noproxy '*' --silent -X POST "$base/api/text/create?path=%2Fdata%2FPS5LM&name=quit" | Out-Null
$listing0 = & curl.exe --noproxy '*' --silent -G "$base/api/list" --data-urlencode 'path=/data/PS5LM'
if (-not (($listing0 | ConvertFrom-Json).entries | Where-Object { $_.name -eq 'quit' })) { throw 'quit file not created - aborting' }
$down = $false
$deadline = (Get-Date).AddMinutes(3)
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 3
    $code = & curl.exe --noproxy '*' -s -o NUL -w '%{http_code}' --max-time 5 "$api/health"
    if ($code -ne '200') { $down = $true; break }
}
if (-not $down) { Write-Output 'WARN: app did not report down within 3 min (health was already 000); proceeding to launch anyway' }
Start-Sleep -Seconds 3

# --- phase 2: launch fresh (eboot already uploaded; args = MTP version ba6b4347) ---
Write-Output '=== phase 2: launch-elf (MTP) ==='
& curl.exe --noproxy '*' --silent -X POST "$base/api/launch-elf" -H 'Content-Type: application/x-www-form-urlencoded' --data 'path=%2Fdata%2FPS5LM%2Flaunch-PPSA99575.elf' | Out-Null
$up = $false
$deadline = (Get-Date).AddMinutes(8)
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 10
    $code = & curl.exe --noproxy '*' -s -o NUL -w '%{http_code}' --max-time 5 "$api/health"
    if ($code -eq '200') { $up = $true; break }
}
if (-not $up) {
    Write-Output 'SERVER DID NOT COME UP - app.log tail:'
    $logTail = & curl.exe --noproxy '*' --silent -G "$base/api/text" --data-urlencode 'path=/data/PS5LM/app.log'
    Write-Output (($logTail -split "`n") | Select-Object -Last 30)
    exit 2
}
Start-Sleep -Seconds 3
$log = & curl.exe --noproxy '*' --silent -G "$base/api/text" --data-urlencode 'path=/data/PS5LM/app.log'
$log = $log -join "`n"
Set-Content -Path 'D:\AIProjects\PS5LM\app-mtp-6144-boot.log' -Value $log
if ($log -match 'GGML_ASSERT|out of memory|ErrorOutOfDeviceMemory') { throw 'MTP allocation/assertion gate failed' }
if ($log -notmatch 'memory when ready:.*pool free ([0-9.]+) GiB' -or [double]$Matches[1] -lt 0.75) { throw 'MTP memory gate failed or missing' }
Write-Output "Ready pool free: $($Matches[1]) GiB"
$mtp = $log -split "`n" | Select-String -Pattern 'mtp|draft|spec|n_mtp|nextn' | Select-Object -Last 8
Write-Output '--- MTP/draft log lines ---'; $mtp
$smokeBody = Join-Path $env:TEMP 'ps5lm-smoke.json'
Set-Content -Path $smokeBody -NoNewline -Value '{"messages":[{"role":"user","content":"Reply with exactly: ready"}],"max_tokens":8,"temperature":0,"chat_template_kwargs":{"enable_thinking":false}}'
$smoke = & curl.exe --noproxy '*' --silent --max-time 180 "$api/v1/chat/completions" -H 'Content-Type: application/json' --data "@$smokeBody"
Write-Output "smoke: $smoke"
if ($smoke -match 'ready') { Write-Output 'MTP-LAUNCH COMPLETE' } else { Write-Output 'WARN: smoke failed'; exit 3 }
