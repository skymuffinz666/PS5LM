param(
    [string]$ExpectedSha = '91c985955652b7ca9d0c379218bb4decfa60dfcf70bc46c54bf8b92aaaeb3827'
)
# Restart the on-device app (k4 eboot already uploaded): quit -> wait down -> verify quit consumed -> launch -> wait up -> smoke.
$ErrorActionPreference = 'Stop'
$base = 'http://192.168.1.44:8888'

# --- phase 1: quit + wait for the running instance to end (consumes the quit file) ---
Write-Output '=== phase 1: quit request ==='
& curl.exe --noproxy '*' --silent -X POST "$base/api/text/create?path=%2Fdata%2FPS5LM&name=quit" | Out-Null
$listing0 = & curl.exe --noproxy '*' --silent -G "$base/api/list" --data-urlencode 'path=/data/PS5LM'
if (-not (($listing0 | ConvertFrom-Json).entries | Where-Object { $_.name -eq 'quit' })) { throw 'quit file not created - aborting' }
$down = $false
$deadline = (Get-Date).AddMinutes(3)
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 3
    $code = & curl.exe --noproxy '*' -s -o NUL -w '%{http_code}' --max-time 5 'http://192.168.1.44:8081/health'
    if ($code -ne '200') { $down = $true; break }
}
if (-not $down) { throw 'app did not end within 3 min - aborting before launch' }
Start-Sleep -Seconds 3

# --- phase 1b: verify the quit file was consumed (leftover-quit gotcha guard) ---
$listingQ = & curl.exe --noproxy '*' --silent -G "$base/api/list" --data-urlencode 'path=/data/PS5LM'
$qLeft = ($listingQ | ConvertFrom-Json).entries | Where-Object { $_.name -eq 'quit' }
if ($qLeft) { Write-Output 'WARN: quit file still present (instance may be stuck) - launching anyway may die on it' } else { Write-Output 'quit file consumed - clean to launch' }

# --- phase 2: launch (eboot already on device; no re-upload) ---
Write-Output '=== phase 2: launching (k4 eboot already deployed) ==='
& curl.exe --noproxy '*' --silent -X POST "$base/api/launch-elf" -H 'Content-Type: application/x-www-form-urlencoded' --data 'path=%2Fdata%2FPS5LM%2Flaunch-PPSA99575.elf' | Out-Null
$up = $false
$deadline = (Get-Date).AddMinutes(8)
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 10
    $code = & curl.exe --noproxy '*' -s -o NUL -w '%{http_code}' --max-time 5 'http://192.168.1.44:8081/health'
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
Set-Content -Path 'D:\AIProjects\PS5LM\app-k4-restart.log' -Value $log -NoNewline
if ($log -match 'GGML_ASSERT|out of memory|ErrorOutOfDeviceMemory') { Write-Output 'WARN: error patterns in boot log'; exit 3 }
$smokeBody = Join-Path $env:TEMP 'ps5lm-smoke.json'
Set-Content -Path $smokeBody -NoNewline -Value '{"messages":[{"role":"user","content":"Reply with exactly: ready"}],"max_tokens":8,"temperature":0,"chat_template_kwargs":{"enable_thinking":false}}'
$smoke = & curl.exe --noproxy '*' --silent --max-time 180 'http://192.168.1.44:8081/v1/chat/completions' -H 'Content-Type: application/json' --data "@$smokeBody"
Write-Output "smoke: $smoke"
if ($smoke -match 'ready') { Write-Output 'RESTART-K4 COMPLETE: k4 app healthy' } else { Write-Output 'WARN: smoke failed'; exit 3 }
