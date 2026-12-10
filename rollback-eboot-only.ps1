param([switch]$Execute)
# Rollback eboot only: v0.11.1 eboot + KEEP current app-args.txt (ub256 production state).
# (rollback-cd.ps1 would also clobber args with combo - do not use here.)
$ErrorActionPreference = 'Stop'
$base = 'http://192.168.1.44:8888'
$dest = '/data/homebrew/PPSA99575'
$oldEboot = 'D:\AIProjects\PS5LM\deploy-v0.11.1\eboot.bin'
$oldSha = '90b77d125ae9eff2eccd1a1e9f6cddca0e4b589a7389c73f312b721934d510b6'
$oldSize = 108792506

$h = (Get-FileHash -Algorithm SHA256 $oldEboot).Hash.ToLowerInvariant()
if ($h -ne $oldSha) { throw "rollback artifact corrupt: $h" }
Write-Output 'rollback artifact verified (v0.11.1 eboot 90b77d12...)'
if (-not $Execute) { Write-Output 'DRY RUN - pass -Execute to run'; exit 0 }

function Upload-One($local, $relName, $destDir, $overwrite) {
    $size = (Get-Item -LiteralPath $local).Length
    $prepBody = 'path=' + [uri]::EscapeDataString($destDir) + '&src=' + [uri]::EscapeDataString($relName) + '&total=' + $size + '&count=1&rels=' + [uri]::EscapeDataString($relName) + '&sizes=' + $size + '&overwrite=' + $overwrite
    $prepRaw = & curl.exe --noproxy '*' --fail --silent --show-error -X POST "$base/api/upload/prepare" -H 'Content-Type: application/x-www-form-urlencoded' --data $prepBody
    $prep = $prepRaw | ConvertFrom-Json
    if ($null -eq $prep.task_id) { throw "prepare failed: $prepRaw" }
    $taskId = $prep.task_id
    $destEnc = [uri]::EscapeDataString($destDir)
    try {
        & curl.exe --noproxy '*' --fail --silent --show-error --max-time 1800 -X POST "$base/api/upload-file" -H 'Content-Type: application/octet-stream' -H "X-WFM-Task-ID: $taskId" -H "X-WFM-Path: $destEnc" -H "X-WFM-Rel: $relName" -H "X-WFM-Size: $size" -H "X-WFM-Overwrite: $overwrite" --upload-file $local
        if ($LASTEXITCODE -ne 0) { throw "upload-file failed, curl exit $LASTEXITCODE" }
        & curl.exe --noproxy '*' --fail --silent --show-error -X POST "$base/api/upload/finish?task_id=$taskId" | Out-Null
    } catch {
        & curl.exe --noproxy '*' --silent -X POST "$base/api/cancel?id=$taskId" | Out-Null
        & curl.exe --noproxy '*' --silent -X POST "$base/api/upload/finish?task_id=$taskId" | Out-Null
        throw
    }
    Write-Output "uploaded: $relName -> $destDir"
}

# quit
& curl.exe --noproxy '*' --silent -X POST "$base/api/text/create?path=%2Fdata%2FPS5LM&name=quit" | Out-Null
$down = $false
$deadline = (Get-Date).AddMinutes(3)
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 3
    $code = & curl.exe --noproxy '*' -s -o NUL -w '%{http_code}' --max-time 5 'http://192.168.1.44:8081/health'
    if ($code -ne '200') { $down = $true; break }
}
if (-not $down) { throw 'app did not end within 3 min' }
Start-Sleep -Seconds 3

Upload-One $oldEboot 'eboot.bin' $dest 1

# args: verify untouched (ub256 production), do NOT overwrite
& curl.exe --noproxy '*' -s -G "$base/api/text" --data-urlencode 'path=/data/PS5LM/app-args.txt' -o D:\AIProjects\PS5LM\remote-args-post-rollback.txt
if ((Get-FileHash D:\AIProjects\PS5LM\remote-args-post-rollback.txt).Hash -eq (Get-FileHash D:\AIProjects\PS5LM\qwen4-app-args.ub256.txt).Hash) {
    Write-Output 'args readback == qwen4-app-args.ub256.txt (byte-identical, kept)'
} else {
    Write-Output 'WARN: args readback differs from ub256 canonical - inspect remote-args-post-rollback.txt'
}

& curl.exe --noproxy '*' --silent -X POST "$base/api/launch-elf" -H 'Content-Type: application/x-www-form-urlencoded' --data 'path=%2Fdata%2FPS5LM%2Flaunch-PPSA99575.elf' | Out-Null
$up = $false
$deadline = (Get-Date).AddMinutes(8)
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 10
    $code = & curl.exe --noproxy '*' -s -o NUL -w '%{http_code}' --max-time 5 'http://192.168.1.44:8081/health'
    if ($code -eq '200') { $up = $true; break }
}
if (-not $up) { Write-Output 'SERVER DID NOT COME UP - manual intervention needed'; exit 2 }
Start-Sleep -Seconds 3
$listing = & curl.exe --noproxy '*' --silent -G "$base/api/list" --data-urlencode "path=$dest"
$e = ($listing | ConvertFrom-Json).entries | Where-Object { $_.name -eq 'eboot.bin' }
if ($e.size -ne $oldSize) { throw "remote eboot size wrong: $($e.size) != $oldSize" }
Set-Content -Path D:\AIProjects\PS5LM\smoke-payload.json -Value '{"messages":[{"role":"user","content":"Reply with exactly: ready"}],"max_tokens":8,"temperature":0}' -Encoding ASCII -NoNewline
$smoke = & curl.exe --noproxy '*' -s --max-time 180 'http://192.168.1.44:8081/v1/chat/completions' -H 'Content-Type: application/json' --data-binary '@D:\AIProjects\PS5LM\smoke-payload.json'
Write-Output "eboot on console: $($e.size) bytes; smoke: $($smoke.Substring(0, [Math]::Min(120, $smoke.Length)))"
if ($smoke -match '"object":"chat.completion"') { Write-Output 'ROLLBACK COMPLETE: v0.11.1 eboot + ub256 args, healthy' } else { Write-Output 'WARN: unexpected smoke response'; exit 3 }
