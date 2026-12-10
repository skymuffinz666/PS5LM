param(
    [switch]$Execute
)
# Rollback: restore v0.11.1 eboot + production combo args, relaunch.
# Use when the cache-disk build fails to boot or misbehaves.
$ErrorActionPreference = 'Stop'
$base = 'http://192.168.1.44:8888'
$dest = '/data/homebrew/PPSA99575'
$oldEboot    = 'D:\AIProjects\PS5LM\deploy-v0.11.1\eboot.bin'
$oldEbootSha = '90b77d125ae9eff2eccd1a1e9f6cddca0e4b589a7389c73f312b721934d510b6'
$comboArgs   = 'D:\AIProjects\PS5LM\qwen4-app-args.combo.txt'

$h = (Get-FileHash -Algorithm SHA256 $oldEboot).Hash.ToLowerInvariant()
if ($h -ne $oldEbootSha) { throw "rollback artifact corrupt: $h" }
Write-Output 'rollback artifact verified'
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
Upload-One $comboArgs 'app-args.txt' '/data/PS5LM' 1

& curl.exe --noproxy '*' --silent -X POST "$base/api/launch-elf" -H 'Content-Type: application/x-www-form-urlencoded' --data 'path=%2Fdata%2FPS5LM%2Flaunch-PPSA99575.elf' | Out-Null
$up = $false
$deadline = (Get-Date).AddMinutes(8)
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 10
    $code = & curl.exe --noproxy '*' -s -o NUL -w '%{http_code}' --max-time 5 'http://192.168.1.44:8081/health'
    if ($code -eq '200') { $up = $true; break }
}
if (-not $up) { Write-Output 'ROLLBACK SERVER DID NOT COME UP - manual intervention needed'; exit 2 }
Write-Output 'ROLLBACK COMPLETE: v0.11.1 + combo args restored and healthy'
