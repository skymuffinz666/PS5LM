param(
    [switch]$Execute   # without this, the script only prints the plan
)
$ErrorActionPreference = 'Stop'
$base = 'http://192.168.1.44:8888'
$stage = 'D:\AIProjects\PS5LM\deploy-v0.11.1'
$dest = '/data/homebrew/PPSA99575'

# file -> remote relative path, expected sha256 (from build result.json / staging)
$files = @(
    @{ local = 'eboot.bin';            rel = 'eboot.bin';                 sha = '90b77d125ae9eff2eccd1a1e9f6cddca0e4b589a7389c73f312b721934d510b6' },
    @{ local = 'param.json';           rel = 'sce_sys/param.json';        sha = '8ff0c819e5603e18840b3d0d34b8a8e71e3b5990771793c50adcdf170ea613e7' },
    @{ local = 'icon0.png';            rel = 'sce_sys/icon0.png';         sha = '5c9d1d8bd19b8c1aaf722313e6a1f119f4a3918bd1250db81d44b48b700c14f6' },
    @{ local = 'pic0.dds';             rel = 'sce_sys/pic0.dds';          sha = '8a3458c3ab3af3554d61322b789d353d4ecc699af268ae7e93041cf1f39ab514' },
    @{ local = 'pic1.dds';             rel = 'sce_sys/pic1.dds';          sha = '8a3458c3ab3af3554d61322b789d353d4ecc699af268ae7e93041cf1f39ab514' },
    @{ local = 'ps5lm-ftpsrv.elf';     rel = 'payloads/ps5lm-ftpsrv.elf'; sha = 'bb303f34f6ca34d4edf553730c93f877bf73c35480c72d3fcbee73506908c944' },
    @{ local = 'libc.prx';             rel = 'sce_module/libc.prx';       sha = 'e6ff45d16adf687855cc3b33b0c8a4132b6504360b221e0a34c7e99fb3ba0036' }
)

function Verify-Local {
    foreach ($f in $files) {
        $p = Join-Path $stage $f.local
        $item = Get-Item -LiteralPath $p
        $h = (Get-FileHash -Algorithm SHA256 $p).Hash.ToLowerInvariant()
        if ($h -ne $f.sha) { throw "$($f.local): local sha mismatch $h" }
        Write-Output ("staged OK: {0} ({1} bytes)" -f $f.rel, $item.Length)
        $f | Add-Member -NotePropertyName size -NotePropertyValue $item.Length -Force
    }
}

function Upload-One($f, $destDir) {
    $prepBody = 'path=' + [uri]::EscapeDataString($destDir) +
        '&src=' + [uri]::EscapeDataString($f.local) +
        '&total=' + $f.size + '&count=1' +
        '&rels=' + [uri]::EscapeDataString($f.local) +
        '&sizes=' + $f.size + '&overwrite=1'
    $prepRaw = & curl.exe --noproxy '*' --fail --silent --show-error -X POST "$base/api/upload/prepare" -H 'Content-Type: application/x-www-form-urlencoded' --data $prepBody
    $prep = $prepRaw | ConvertFrom-Json
    if ($null -eq $prep.task_id) { throw "prepare failed for $($f.local): $prepRaw" }
    $taskId = $prep.task_id
    $destEnc = [uri]::EscapeDataString($destDir)
    try {
        & curl.exe --noproxy '*' --fail --silent --show-error --max-time 1800 -X POST "$base/api/upload-file" -H 'Content-Type: application/octet-stream' -H "X-WFM-Task-ID: $taskId" -H "X-WFM-Path: $destEnc" -H "X-WFM-Rel: $($f.local)" -H "X-WFM-Size: $($f.size)" -H 'X-WFM-Overwrite: 1' --upload-file (Join-Path $stage $f.local)
        if ($LASTEXITCODE -ne 0) { throw "upload-file failed for $($f.local), curl exit $LASTEXITCODE" }
        & curl.exe --noproxy '*' --fail --silent --show-error -X POST "$base/api/upload/finish?task_id=$taskId" | Out-Null
    } catch {
        & curl.exe --noproxy '*' --silent -X POST "$base/api/cancel?id=$taskId" | Out-Null
        & curl.exe --noproxy '*' --silent -X POST "$base/api/upload/finish?task_id=$taskId" | Out-Null
        throw
    }
    Write-Output "uploaded: $($f.rel) -> $destDir"
}

Write-Output '=== plan ==='
Write-Output '1. create /data/PS5LM/quit  -> app ends itself (safe title close)'
Write-Output '2. wait for :8081 to go down + "quit requested" in app.log'
Write-Output '3. upload 7 files (overwrite=1) into /data/homebrew/PPSA99575/'
Write-Output '4. POST /api/launch-elf path=/data/PS5LM/launch-PPSA99575.elf'
Write-Output '5. wait for :8081 health + app.log "version 0.11.1"'
Verify-Local
if (-not $Execute) { Write-Output 'DRY RUN - pass -Execute to run'; exit 0 }

# --- 1. quit ---
Write-Output '=== step 1: quit request ==='
$createRaw = & curl.exe --noproxy '*' --silent -X POST "$base/api/text/create?path=%2Fdata%2FPS5LM&name=quit"
Write-Output "text create response: $createRaw"
$listing0 = & curl.exe --noproxy '*' --silent -G "$base/api/list" --data-urlencode 'path=/data/PS5LM'
$quitEntry = ($listing0 | ConvertFrom-Json).entries | Where-Object { $_.name -eq 'quit' }
if (-not $quitEntry) { throw 'quit file was not created - aborting before any damage' }
Write-Output 'quit file present; app should end within ~30 s'

# --- 2. wait for down ---
Write-Output '=== step 2: waiting for the app to end ==='
$down = $false
$deadline = (Get-Date).AddMinutes(3)
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 3
    $code = & curl.exe --noproxy '*' -s -o NUL -w '%{http_code}' --max-time 5 'http://192.168.1.44:8081/health'
    if ($code -ne '200') { $down = $true; Write-Output "app server down (probe: $code)"; break }
}
if (-not $down) { throw 'app did not end within 3 min - aborting before deploy (no files touched)' }
Start-Sleep -Seconds 3
$logRaw = & curl.exe --noproxy '*' --silent -G "$base/api/text" --data-urlencode 'path=/data/PS5LM/app.log'
if ($logRaw -notmatch 'quit requested') { Write-Output 'WARN: no "quit requested" line in app.log yet' }
Write-Output 'manager still reachable after app end - proceeding with deploy'

# --- 3. deploy ---
Write-Output '=== step 3: deploying v0.11.1 files ==='
foreach ($f in $files) {
    $dir = if ($f.rel -match '/') { $dest + '/' + ($f.rel -replace '/[^/]*$', '') } else { $dest }
    Upload-One $f $dir
}
# verify sizes via listing
foreach ($sub in @('', 'sce_sys', 'payloads', 'sce_module')) {
    $p = if ($sub) { "$dest/$sub" } else { $dest }
    $listing = & curl.exe --noproxy '*' --silent -G "$base/api/list" --data-urlencode "path=$p"
    Write-Output "listing ${p}: $($listing)"
}

# --- 4. launch ---
Write-Output '=== step 4: launching the title ==='
$launchRaw = & curl.exe --noproxy '*' --silent -X POST "$base/api/launch-elf" -H 'Content-Type: application/x-www-form-urlencoded' --data 'path=%2Fdata%2FPS5LM%2Flaunch-PPSA99575.elf'
Write-Output "launch-elf response: $launchRaw"

# --- 5. wait for the new server ---
Write-Output '=== step 5: waiting for v0.11.1 to come up ==='
$up = $false
$deadline = (Get-Date).AddMinutes(8)
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 10
    $code = & curl.exe --noproxy '*' -s -o NUL -w '%{http_code}' --max-time 5 'http://192.168.1.44:8081/health'
    if ($code -eq '200') { $up = $true; break }
}
if (-not $up) {
    $logTail = & curl.exe --noproxy '*' --silent -G "$base/api/text" --data-urlencode 'path=/data/PS5LM/app.log'
    Write-Output 'SERVER DID NOT COME UP - app.log tail:'
    Write-Output ($logTail -split "`n" | Select-Object -Last 30)
    exit 2
}
Start-Sleep -Seconds 2
$log = & curl.exe --noproxy '*' --silent -G "$base/api/text" --data-urlencode 'path=/data/PS5LM/app.log'
$first = ($log -split "`n" | Select-Object -First 3) -join ' | '
Write-Output "app.log head: $first"
if ($log -match 'version 0\.11\.1') { Write-Output 'UPGRADE COMPLETE: version 0.11.1 confirmed in app.log' }
else { Write-Output 'WARN: version 0.11.1 NOT found in app.log - inspect!'; exit 3 }
