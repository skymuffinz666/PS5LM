param(
    [switch]$Execute   # without this, the script only prints the plan
)
$ErrorActionPreference = 'Stop'
$base  = 'http://192.168.1.44:8888'
$dest  = '/data/homebrew/PPSA99575'
$stage = 'D:\AIProjects\PS5LM\deploy-cd'

# --- inputs, all hash-pinned ---
$ebootLocal = Join-Path $stage 'eboot.bin'
$ebootSize  = 108903600
$ebootSha   = '3d05b979100ae01baf73e054e67d0da40990950ef368b25a43baa84f26bb1920'  # build result.json (cache-disk build)
$argsNew    = 'D:\AIProjects\PS5LM\qwen4-app-args.cdisk.txt'                        # combo + --cache-disk (LF, 420 B)
$argsBak    = 'D:\AIProjects\PS5LM\qwen4-app-args.combo.txt'                        # current production combo (byte-identical to live)
$oldEbootSha = '90b77d125ae9eff2eccd1a1e9f6cddca0e4b589a7389c73f312b721934d510b6'   # rollback artifact must be intact

function Verify-Local($path, $size, $sha, $label) {
    $item = Get-Item -LiteralPath $path
    if ($item.Length -ne $size) { throw "$label size mismatch: $($item.Length) != $size" }
    $h = (Get-FileHash -Algorithm SHA256 $path).Hash.ToLowerInvariant()
    if ($h -ne $sha) { throw "$label sha mismatch: $h" }
    Write-Output "local verified: $label ($size bytes, $($h.Substring(0,16))...)"
}

Write-Output '=== plan ==='
Write-Output '0. verify local eboot.bin sha + new args file + rollback artifact intact'
Write-Output '1. upload console-side backup: qwen4-app-args.combo.txt -> /data/PS5LM/app-args.combo-nocd.txt (overwrite=0)'
Write-Output '2. create /data/PS5LM/quit -> app ends itself (self-unlinks the quit file)'
Write-Output '3. wait for :8081 to go down (3 min deadline)'
Write-Output '4. upload eboot.bin (overwrite=1) -> /data/homebrew/PPSA99575/   [only file that changed]'
Write-Output '5. upload qwen4-app-args.cdisk.txt (overwrite=1) -> /data/PS5LM/app-args.txt, byte-compare readback'
Write-Output '6. POST /api/launch-elf path=/data/PS5LM/launch-PPSA99575.elf'
Write-Output '7. wait for :8081 health (8 min), then verify: app.log override line, llama.log cache-disk line, /props, smoke chat'
Write-Output 'ROLLBACK if anything fails: re-upload deploy-v0.11.1\eboot.bin + qwen4-app-args.combo.txt, relaunch (rollback-cd.ps1)'

# --- phase 0: local verification ---
Verify-Local $ebootLocal $ebootSize $ebootSha 'eboot.bin (new build)'
$ab = [System.IO.File]::ReadAllBytes($argsNew)
if ($ab.Length -ne 420) { throw "new args file unexpected size: $($ab.Length)" }
if (($ab | Where-Object { $_ -eq 13 }).Count -ne 0) { throw 'new args file contains CR' }
$txt = [System.Text.Encoding]::UTF8.GetString($ab)
if ($txt -notmatch '--cache-disk' -or $txt -notmatch '--cache-disk-mib') { throw 'new args missing cache-disk flags' }
$bb = [System.IO.File]::ReadAllBytes($argsBak)
if ($bb.Length -ne 358) { throw 'combo backup file unexpected size' }
$rb = [System.IO.File]::ReadAllBytes('D:\AIProjects\PS5LM\deploy-v0.11.1\eboot.bin')
$rh = (Get-FileHash -Algorithm SHA256 'D:\AIProjects\PS5LM\deploy-v0.11.1\eboot.bin').Hash.ToLowerInvariant()
if ($rh -ne $oldEbootSha) { throw "ROLLBACK ARTIFACT CORRUPT: $rh" }
Write-Output 'rollback artifact intact: deploy-v0.11.1\eboot.bin sha 90b77d12...'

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

# --- phase 1: console-side backup of current args ---
Write-Output '=== phase 1: console-side args backup ==='
Upload-One $argsBak 'app-args.combo-nocd.txt' '/data/PS5LM' 0

# --- phase 2: quit ---
Write-Output '=== phase 2: quit request ==='
$createRaw = & curl.exe --noproxy '*' --silent -X POST "$base/api/text/create?path=%2Fdata%2FPS5LM&name=quit"
Write-Output "text create response: $createRaw"
$listing0 = & curl.exe --noproxy '*' --silent -G "$base/api/list" --data-urlencode 'path=/data/PS5LM'
$quitEntry = ($listing0 | ConvertFrom-Json).entries | Where-Object { $_.name -eq 'quit' }
if (-not $quitEntry) { throw 'quit file was not created - aborting before any damage' }
Write-Output 'quit file present; app should end within ~30 s'

# --- phase 3: wait for down ---
Write-Output '=== phase 3: waiting for the app to end ==='
$down = $false
$deadline = (Get-Date).AddMinutes(3)
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 3
    $code = & curl.exe --noproxy '*' -s -o NUL -w '%{http_code}' --max-time 5 'http://192.168.1.44:8081/health'
    if ($code -ne '200') { $down = $true; Write-Output "app server down (probe: $code)"; break }
}
if (-not $down) { throw 'app did not end within 3 min - aborting before deploy (no files touched)' }
Start-Sleep -Seconds 3

# --- phase 4: deploy eboot ---
Write-Output '=== phase 4: deploying new eboot.bin ==='
Upload-One $ebootLocal 'eboot.bin' $dest 1
$listingE = & curl.exe --noproxy '*' --silent -G "$base/api/list" --data-urlencode "path=$dest"
$eEntry = ($listingE | ConvertFrom-Json).entries | Where-Object { $_.name -eq 'eboot.bin' }
if (-not $eEntry) { throw 'eboot.bin not found in listing after upload' }
if ($eEntry.size -ne $ebootSize) { throw "remote eboot size mismatch: $($eEntry.size) != $ebootSize" }
Write-Output "remote verified: eboot.bin $($eEntry.size) bytes"

# --- phase 5: new args ---
Write-Output '=== phase 5: installing cache-disk args ==='
Upload-One $argsNew 'app-args.txt' '/data/PS5LM' 1
$readback = & curl.exe --noproxy '*' --silent -G "$base/api/text" --data-urlencode 'path=/data/PS5LM/app-args.txt' -o 'D:\AIProjects\PS5LM\backup-console-pre-cd\readback-app-args.txt'
$rbBytes = [System.IO.File]::ReadAllBytes('D:\AIProjects\PS5LM\backup-console-pre-cd\readback-app-args.txt')
$newBytes = [System.IO.File]::ReadAllBytes($argsNew)
$same = ($rbBytes.Length -eq $newBytes.Length)
if ($same) { for ($i = 0; $i -lt $newBytes.Length; $i++) { if ($rbBytes[$i] -ne $newBytes[$i]) { $same = $false; break } } }
if (-not $same) { throw 'args readback does not match local file byte-for-byte' }
Write-Output 'args readback: byte-for-byte match (420 B, LF)'

# --- phase 6: launch ---
Write-Output '=== phase 6: launching the title ==='
$launchRaw = & curl.exe --noproxy '*' --silent -X POST "$base/api/launch-elf" -H 'Content-Type: application/x-www-form-urlencoded' --data 'path=%2Fdata%2FPS5LM%2Flaunch-PPSA99575.elf'
Write-Output "launch-elf response: $launchRaw"

# --- phase 7: wait + verify ---
Write-Output '=== phase 7: waiting for the new server ==='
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
    Write-Output ($logTail -split "`n" | Select-Object -Last 30)
    Write-Output 'llama.log tail:'
    $llTail = & curl.exe --noproxy '*' --silent -G "$base/api/text" --data-urlencode 'path=/data/PS5LM/llama.log'
    Write-Output ($llTail -split "`n" | Select-Object -Last 30)
    exit 2
}
Start-Sleep -Seconds 2
$log = & curl.exe --noproxy '*' --silent -G "$base/api/text" --data-urlencode 'path=/data/PS5LM/app.log'
if ($log -match 'app-args\.txt overrides the planner') { Write-Output 'app.log: app-args.txt override confirmed' } else { Write-Output 'WARN: no override line in app.log' }
if ($log -match 'version 0\.11\.1') { Write-Output 'app.log: version 0.11.1 confirmed' } else { Write-Output 'WARN: version line not found' }
$llamaLog = & curl.exe --noproxy '*' --silent -G "$base/api/text" --data-urlencode 'path=/data/PS5LM/llama.log'
[System.IO.File]::WriteAllText('D:\AIProjects\PS5LM\variant-logs\post-cd-boot-llama.log', $llamaLog)
$cdLines = $llamaLog -split "`n" | Where-Object { $_ -match 'cache.?disk|prompt-cache|disk_dir' }
Write-Output "llama.log cache-disk lines ($($cdLines.Count)):"
$cdLines | Select-Object -First 10 | ForEach-Object { Write-Output "  $_" }
$props = & curl.exe --noproxy '*' --silent --max-time 10 'http://192.168.1.44:8081/props' | ConvertFrom-Json
Write-Output ("props: model={0} n_ctx={1}" -f $props.model_path, $props.n_ctx)
$smoke = & curl.exe --noproxy '*' --silent --max-time 120 'http://192.168.1.44:8081/v1/chat/completions' -H 'Content-Type: application/json' --data '{"messages":[{"role":"user","content":"Reply with exactly: ready"}],"max_tokens":8,"temperature":0}'
Write-Output "smoke chat: $smoke"
if ($smoke -match 'ready') { Write-Output 'DEPLOY COMPLETE: cache-disk build up, args installed, inference verified' } else { Write-Output 'WARN: smoke chat did not return ready - inspect!'; exit 3 }
