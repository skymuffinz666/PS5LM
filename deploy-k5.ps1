$ErrorActionPreference = 'Stop'
$base = 'http://192.168.1.44:8888'
$api  = 'http://192.168.1.44:8081'
$dest = '/data/homebrew/PPSA99575'
$ebootLocal = 'D:\AIProjects\PS5LM\deploy-k5\eboot.bin'
$ebootSize  = 105474096
$ebootSha   = '30b0804b1d86698a8ed888e5d375fed318ba8407086c355be10a207744fd00a2'   # k5
$rbLocal    = 'D:\AIProjects\PS5LM\deploy-162\eboot-k1.bin'
$rbSize     = 105480112
$rbSha      = 'f308a5028814112d1474f0c7acd1fbe38cb9c31c52d3574623250da07f3af816'  # k1 prod (rollback)
$launchElf  = '%2Fdata%2FPS5LM%2Flaunch-PPSA99575.elf'

function Verify-Local($path, $size, $sha, $label) {
    $item = Get-Item -LiteralPath $path
    if ($item.Length -ne $size) { throw "$label size mismatch: $($item.Length) != $size" }
    $h = (Get-FileHash -Algorithm SHA256 $path).Hash.ToLowerInvariant()
    if ($h -ne $sha) { throw "$label sha mismatch: $h != $sha" }
    Write-Output "  verified $label ($size bytes, $($h.Substring(0,12))...)"
}
function Upload-One($local, $relName, $destDir, $overwrite) {
    $size = (Get-Item -LiteralPath $local).Length
    $prepBody = 'path=' + [uri]::EscapeDataString($destDir) + '&src=' + [uri]::EscapeDataString($relName) +
        '&total=' + $size + '&count=1&rels=' + [uri]::EscapeDataString($relName) + '&sizes=' + $size + '&overwrite=' + $overwrite
    $prepRaw = & curl.exe --noproxy '*' --fail --silent --show-error -X POST "$base/api/upload/prepare" -H 'Content-Type: application/x-www-form-urlencoded' --data $prepBody
    $prep = $prepRaw | ConvertFrom-Json
    if ($null -eq $prep.task_id) { throw "prepare failed for $relName : $prepRaw" }
    $taskId = $prep.task_id
    $destEnc = [uri]::EscapeDataString($destDir)
    try {
        & curl.exe --noproxy '*' --fail --silent --show-error --max-time 1800 -X POST "$base/api/upload-file" -H 'Content-Type: application/octet-stream' -H "X-WFM-Task-ID: $taskId" -H "X-WFM-Path: $destEnc" -H "X-WFM-Rel: $relName" -H "X-WFM-Size: $size" -H "X-WFM-Overwrite: $overwrite" --upload-file $local | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "upload-file failed for $relName, curl exit $LASTEXITCODE" }
        & curl.exe --noproxy '*' --fail --silent --show-error -X POST "$base/api/upload/finish?task_id=$taskId" | Out-Null
    } catch {
        & curl.exe --noproxy '*' --silent -X POST "$base/api/cancel?id=$taskId" | Out-Null
        & curl.exe --noproxy '*' --silent -X POST "$base/api/upload/finish?task_id=$taskId" | Out-Null
        throw
    }
    Write-Output "  uploaded $relName -> $destDir (overwrite=$overwrite, $size bytes)"
}
function Health-Code { & curl.exe --noproxy '*' -s -o NUL -w '%{http_code}' --max-time 5 "$api/health" }

Write-Output '=== k5 deploy start ==='
Write-Output '--- phase 0: local verification ---'
Verify-Local $ebootLocal $ebootSize $ebootSha 'k5 eboot.bin'
Verify-Local $rbLocal $rbSize $rbSha 'k1 rollback eboot.bin'

$code0 = Health-Code
Write-Output "initial health: $code0"
if ($code0 -ne '200') { Write-Output 'WARN: app not healthy at start (may already be down)'; }

Write-Output '--- phase 1: quit request ---'
& curl.exe --noproxy '*' --silent -X POST "$base/api/text/create?path=%2Fdata%2FPS5LM&name=quit" | Out-Null
$listing0 = & curl.exe --noproxy '*' --silent -G "$base/api/list" --data-urlencode 'path=/data/PS5LM'
$quitEntry = ($listing0 | ConvertFrom-Json).entries | Where-Object { $_.name -eq 'quit' }
if (-not $quitEntry -and $code0 -eq '200') { throw 'quit file was not created - aborting before any damage' }
Write-Output 'quit requested; waiting for app to end...'

Write-Output '--- phase 2: wait for down (3 min) ---'
$down = $false
$deadline = (Get-Date).AddMinutes(3)
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 3
    $c = Health-Code
    if ($c -ne '200') { $down = $true; Write-Output "  app down (probe: $c)"; break }
}
if (-not $down) { throw 'app did not end within 3 min - aborting before deploy (no files touched)' }
Start-Sleep -Seconds 3

Write-Output '--- phase 3: deploy k5 eboot ---'
Upload-One $ebootLocal 'eboot.bin' $dest 1
$listingE = & curl.exe --noproxy '*' --silent -G "$base/api/list" --data-urlencode "path=$dest"
$eEntry = ($listingE | ConvertFrom-Json).entries | Where-Object { $_.name -eq 'eboot.bin' }
if (-not $eEntry) { throw 'eboot.bin not found in listing after upload' }
if ($eEntry.size -ne $ebootSize) { throw "remote eboot size mismatch: $($eEntry.size) != $ebootSize" }
Write-Output "  remote verified: eboot.bin $($eEntry.size) bytes"

Write-Output '--- phase 4: launch ---'
$launchRaw = & curl.exe --noproxy '*' --silent -X POST "$base/api/launch-elf" -H 'Content-Type: application/x-www-form-urlencoded' --data "path=$launchElf"
Write-Output "  launch-elf: $launchRaw"

Write-Output '--- phase 5: wait for health (8 min) ---'
$up = $false
$deadline = (Get-Date).AddMinutes(8)
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 10
    $c = Health-Code
    if ($c -eq '200') { $up = $true; break }
}
if (-not $up) {
    Write-Output 'SERVER DID NOT COME UP - app.log tail:'
    $logTail = & curl.exe --noproxy '*' --silent -G "$base/api/text" --data-urlencode 'path=/data/PS5LM/app.log'
    Write-Output ($logTail -split "`n" | Select-Object -Last 25)
    exit 2
}
Start-Sleep -Seconds 3

Write-Output '--- phase 6: health up; smoke deferred to smoke-k5.js ---'
Write-Output '=== K5 DEPLOY: eboot installed + server up (run smoke-k5.js next) ==='