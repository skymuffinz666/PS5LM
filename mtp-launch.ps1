$ErrorActionPreference = 'Stop'
$base = 'http://192.168.1.44:8888'
$api  = 'http://192.168.1.44:8081'
Write-Output '=== launch-elf (MTP) ==='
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
    Write-Output (($logTail -split "`n") | Select-Object -Last 25)
    exit 2
}
Start-Sleep -Seconds 3
$log = & curl.exe --noproxy '*' --silent -G "$base/api/text" --data-urlencode 'path=/data/PS5LM/app.log'
Set-Content -Path 'D:\AIProjects\PS5LM\app-mtp-boot.log' -Value $log -NoNewline
if ($log -match 'GGML_ASSERT|out of memory|ErrorOutOfDeviceMemory') { Write-Output 'WARN: error patterns in boot log'; }
# confirm MTP is active in the log
$mtp = $log -split "`n" | Select-String -Pattern 'mtp|draft-mtp|spec-draft|n_mtp' | Select-Object -Last 5
Write-Output "--- MTP log lines ---"; $mtp
$smokeBody = Join-Path $env:TEMP 'ps5lm-smoke.json'
Set-Content -Path $smokeBody -NoNewline -Value '{"messages":[{"role":"user","content":"Reply with exactly: ready"}],"max_tokens":8,"temperature":0,"chat_template_kwargs":{"enable_thinking":false}}'
$smoke = & curl.exe --noproxy '*' --silent --max-time 180 "$api/v1/chat/completions" -H 'Content-Type: application/json' --data "@$smokeBody"
Write-Output "smoke: $smoke"
if ($smoke -match 'ready') { Write-Output 'MTP-LAUNCH COMPLETE' } else { Write-Output 'WARN: smoke failed'; exit 3 }
