param(
    [string]$EbootLocal = 'D:\AIProjects\PS5LM\deploy-159\eboot.bin',
    [string]$ExpectedSha = '',   # fill after build; empty = record-only (no pin check)
    [switch]$Execute
)
# Deploy the #159 test build (eboot.bin only; production args stay untouched).
# Rollback: deploy-v0.11.1\eboot.bin (sha 90b77d12...) + qwen4-app-args.moe7168.txt.
$ErrorActionPreference = 'Stop'
$base = 'http://192.168.1.44:8888'
$dest = '/data/homebrew/PPSA99575'

# --- phase 0: verify local artifact + rollback artifact ---
$item = Get-Item -LiteralPath $EbootLocal
$sha = (Get-FileHash -Algorithm SHA256 $EbootLocal).Hash.ToLowerInvariant()
Write-Output ("new eboot: {0} bytes sha256 {1}" -f $item.Length, $sha)
if ($ExpectedSha -and $sha -ne $ExpectedSha) { throw "eboot sha mismatch: $sha" }
$rb = (Get-FileHash -Algorithm SHA256 'D:\AIProjects\PS5LM\deploy-v0.11.1\eboot.bin').Hash.ToLowerInvariant()
if ($rb -ne '90b77d125ae9eff2eccd1a1e9f6cddca0e4b589a7389c73f312b721934d510b6') { throw "ROLLBACK ARTIFACT CORRUPT: $rb" }
Write-Output 'rollback artifact intact (deploy-v0.11.1\eboot.bin sha 90b77d12...)'
# save the build's eboot beside the rollback set for forensics
Copy-Item -LiteralPath $EbootLocal 'D:\AIProjects\PS5LM\deploy-159\eboot-recorded.bin' -Force

if (-not $Execute) { Write-Output 'DRY RUN - pass -Execute to run'; exit 0 }

function Upload-One($local, $relName, $destDir, $overwrite) {
    $size = (Get-Item -LiteralPath $local).Length
    $prepBody = 'path=' + [uri]::EscapeDataString($destDir) +
        '&src=' + [uri]::EscapeDataString($relName) +
        '&total=' + $size + '&count=1' +
        '&rels=' + [uri]::EscapeDataString($relName) +
        '&sizes=' + $size + '&overwrite=' + $overwrite
    $prepRaw = & curl.exe --noproxy '*' --fail --silent --show-error -X POST "$base/api/upload/prepare" -H 'Content-Type: application/x-www-form-urlencoded' --data $prepBody
    $prep = $prepRaw | ConvertFrom-Json
    if ($null -eq $prep.task_id) { throw "prepare failed for $relName : $prepRaw" }
    $taskId = $prep.task_id
    $destEnc = [uri]::EscapeDataString($destDir)
    try {
        & curl.exe --noproxy '*' --fail --silent --show-error --max-time 1800 -X POST "$base/api/upload-file" -H 'Content-Type: application/octet-stream' -H "X-WFM-Task-ID: $taskId" -H "X-WFM-Path: $destEnc" -H "X-WFM-Rel: $relName" -H "X-WFM-Size: $size" -H "X-WFM-Overwrite: $overwrite" --upload-file $local
        if ($LASTEXITCODE -ne 0) { throw "upload-file failed for $relName, curl exit $LASTEXITCODE" }
        & curl.exe --noproxy '*' --fail --silent --show-error -X POST "$base/api/upload/finish?task_id=$taskId" | Out-Null
    } catch {
        & curl.exe --noproxy '*' --silent -X POST "$base/api/cancel?id=$taskId" | Out-Null
        & curl.exe --noproxy '*' --silent -X POST "$base/api/upload/finish?task_id=$taskId" | Out-Null
        throw
    }
    Write-Output "uploaded: $relName -> $destDir (overwrite=$overwrite)"
}

# --- phase 1: quit ---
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
if (-not $down) { throw 'app did not end within 3 min - aborting before deploy (no files touched)' }
Start-Sleep -Seconds 3

# --- phase 2: upload eboot ---
Write-Output '=== phase 2: deploying #159 test eboot ==='
Upload-One $EbootLocal 'eboot.bin' $dest 1
$listingE = & curl.exe --noproxy '*' --silent -G "$base/api/list" --data-urlencode "path=$dest"
$eEntry = ($listingE | ConvertFrom-Json).entries | Where-Object { $_.name -eq 'eboot.bin' }
if (-not $eEntry) { throw 'eboot.bin not found in listing after upload' }
if ($eEntry.size -ne $item.Length) { throw "remote eboot size mismatch: $($eEntry.size) != $($item.Length)" }
Write-Output "remote verified: eboot.bin $($eEntry.size) bytes"

# --- phase 3: launch ---
Write-Output '=== phase 3: launching ==='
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
    Write-Output 'ROLLBACK HINT: powershell -File rollback-cd.ps1 -Execute (then swap combo args for qwen4-app-args.moe7168.txt)'
    exit 2
}
Start-Sleep -Seconds 3
$log = & curl.exe --noproxy '*' --silent -G "$base/api/text" --data-urlencode 'path=/data/PS5LM/app.log'
Set-Content -Path 'D:\AIProjects\PS5LM\app-159-boot.log' -Value $log -NoNewline
if ($log -match 'GGML_ASSERT|out of memory|ErrorOutOfDeviceMemory') { Write-Output 'WARN: error patterns in boot log'; exit 3 }
# smoke body via temp file: PS 5.1 strips embedded double quotes when passing
# inline JSON to curl.exe (server saw {messages:...} -> parse_error 400)
$smokeBody = Join-Path $env:TEMP 'ps5lm-smoke.json'
Set-Content -Path $smokeBody -NoNewline -Value '{"messages":[{"role":"user","content":"Reply with exactly: ready"}],"max_tokens":8,"temperature":0,"chat_template_kwargs":{"enable_thinking":false}}'
$smoke = & curl.exe --noproxy '*' --silent --max-time 180 'http://192.168.1.44:8081/v1/chat/completions' -H 'Content-Type: application/json' --data "@$smokeBody"
Write-Output "smoke: $smoke"
if ($smoke -match 'ready') { Write-Output "DEPLOY-159 COMPLETE: eboot sha $sha, $($item.Length) bytes" } else { Write-Output 'WARN: smoke failed - inspect, rollback candidate'; exit 3 }
