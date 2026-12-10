param(
    [string]$Label = 'restart'
)
$ErrorActionPreference = 'Continue'
. (Join-Path $PSScriptRoot 'config\ps5lm-config.ps1')   # $PS5LM_HOST / $PS5LM_WEB_API / $PS5LM_LLM_API
$base = "http://${PS5LM_HOST}:${PS5LM_WEB_API}"

function Health { return (& curl.exe --noproxy '*' -s -o NUL -w '%{http_code}' --max-time 5 "http://${PS5LM_HOST}:${PS5LM_LLM_API}/health") }

Write-Output "[$Label] step 1: quit request"
$createRaw = & curl.exe --noproxy '*' --silent -X POST "$base/api/text/create?path=%2Fdata%2FPS5LM&name=quit"
Write-Output "[$Label] text create: $createRaw"
$listing = & curl.exe --noproxy '*' --silent -G "$base/api/list" --data-urlencode 'path=/data/PS5LM'
if (-not (($listing | ConvertFrom-Json).entries | Where-Object { $_.name -eq 'quit' })) {
    # create may have failed because a stale quit file exists - check content-independent presence
    Write-Output "[$Label] WARN: quit file not visible in listing; checking server state anyway"
}

Write-Output "[$Label] step 2: waiting for the app to end"
$down = $false
$deadline = (Get-Date).AddMinutes(3)
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 3
    if ((Health) -ne '200') { $down = $true; Write-Output "[$Label] server down"; break }
}
if (-not $down) { throw "[$Label] app did not end within 3 min - aborting (no launch attempted)" }
Start-Sleep -Seconds 3

Write-Output "[$Label] step 3: launch-elf"
$launchRaw = & curl.exe --noproxy '*' --silent -X POST "$base/api/launch-elf" -H 'Content-Type: application/x-www-form-urlencoded' --data 'path=%2Fdata%2FPS5LM%2Flaunch-PPSA99575.elf'
Write-Output "[$Label] launch-elf response: $launchRaw"

Write-Output "[$Label] step 4: waiting for the server"
$up = $false
$deadline = (Get-Date).AddMinutes(10)
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 10
    if ((Health) -eq '200') { $up = $true; break }
}
$log = & curl.exe --noproxy '*' --silent -G "$base/api/text" --data-urlencode 'path=/data/PS5LM/app.log'
$logFile = "D:\AIProjects\PS5LM\app-$Label-boot.log"
Set-Content -Path $logFile -Value $log -NoNewline
if (-not $up) {
    Write-Output "[$Label] SERVER DID NOT COME UP - log tail:"
    Write-Output (($log -split "`n") | Select-Object -Last 40)
    exit 2
}
$head = ($log -split "`n" | Select-Object -First 2) -join ' | '
Write-Output "[$Label] UP. app.log head: $head"
$bad = $log | Select-String -Pattern 'GGML_ASSERT|Assertion|ErrorOutOfDeviceMemory|out of memory|failed to create' -AllMatches
if ($bad) {
    Write-Output "[$Label] WARNING - error patterns in log:"
    $bad | Select-Object -First 10 | ForEach-Object { Write-Output $_.Line }
    exit 3
}
Write-Output "[$Label] no assert/OOM patterns in app.log"

Write-Output "[$Label] step 5: warmup (shifts the ~8 s cold expert-cache cost off the first real conversation; findings §14.3)"
$env:PS5LM_HOST = $PS5LM_HOST
& node (Join-Path $PSScriptRoot 'warmup.js') 240
if ($LASTEXITCODE -ne 0) {
    Write-Output "[$Label] WARN: warmup failed (server is UP; first real request will pay the cold-start tax)"
} else {
    Write-Output "[$Label] warmup OK"
}
