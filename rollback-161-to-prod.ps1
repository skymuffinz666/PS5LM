param([switch]$Execute)
# Rollback-161-to-prod: restore PINNED prod after the #161 QSA NVMe KV arms.
#
# Why: the #161 adoption verdict is PARKED (arm 1 crashed on the 256 scratch-cap
# assert; arm 2 runs clean but shows no measured win and lacks engine proofs).
# Rule: prod args/build stay unchanged unless a lever is ADOPTED. So we restore
# the pinned prod shape recorded in upstream-watch.md §BASELINE:
#   build  eboot 680d46f2... (108,958,640 B)  <- was #161 d0889651... (109,007,216 B)
#   args   qwen4-app-args.ub512.txt  (-b 512 -ub 512, no --sys-cache-mib)
#   env    LLAMA_COMPACT_KPOOL=1 only         <- drops LLAMA_QSA_NVME_KV=1
#
# Order matters: args/env are pushed while the app is up, THEN quit -> upload
# (overwrite=1) -> launch-elf -> health -> smoke. eboot upload while running = 409.
# env.txt loader drops the LAST line, so env-readback.txt ends with a blank line.
$ErrorActionPreference = 'Stop'
$base = 'http://192.168.1.44:8888'
$api  = 'http://192.168.1.44:8081'
$dest = '/data/homebrew/PPSA99575'

$prodEboot = 'D:\AIProjects\PS5LM\deploy-lever6\eboot-prod-680d46f2.bin'
$prodSha   = '680d46f292cdd46b9da9e0436f18b083c4d3d1b5eb4e7c401cf26dc5911a7066'
$prodSize  = 108958640
$armEboot  = 'D:\AIProjects\PS5LM\deploy-161\eboot.bin'   # rollback-of-the-rollback

$argsFile  = 'D:\AIProjects\PS5LM\qwen4-app-args.ub512.txt'
$envFile   = 'D:\AIProjects\PS5LM\env-readback.txt'

# --- verify artifacts -------------------------------------------------------
$h = (Get-FileHash -Algorithm SHA256 $prodEboot).Hash.ToLowerInvariant()
if ($h -ne $prodSha) { throw "prod eboot artifact corrupt: $h" }
if ((Get-Item $prodEboot).Length -ne $prodSize) { throw 'prod eboot size mismatch' }
Write-Output "prod eboot verified: 680d46f2... ($prodSize B)"

$hArm = (Get-FileHash -Algorithm SHA256 $armEboot).Hash.ToLowerInvariant()
Write-Output "arm eboot kept for re-adopt: d0889651... -> $armEboot"

if (-not (Test-Path $argsFile)) { throw "missing $argsFile" }
if (-not (Test-Path $envFile))  { throw "missing $envFile" }
# env loader drops the last line: the file must end with a blank line.
$envText = Get-Content -Raw $envFile
if ($envText -notmatch "COMPACT_KPOOL=1\s*$") { throw 'env-readback.txt lost its trailing blank line' }
Write-Output "args/env files verified"

if (-not $Execute) { Write-Output 'DRY RUN - pass -Execute to run'; exit 0 }

# --- snapshot the live arm-2 state before touching it ----------------------
& curl.exe --noproxy '*' -s -G "$base/api/text" --data-urlencode 'path=/data/PS5LM/app-args.txt' `
    -o 'D:\AIProjects\PS5LM\rollback-161-live-args.txt'
& curl.exe --noproxy '*' -s -G "$base/api/text" --data-urlencode 'path=/data/PS5LM/env.txt' `
    -o 'D:\AIProjects\PS5LM\rollback-161-live-env.txt'
Write-Output 'live arm-2 args/env snapshotted to rollback-161-live-*.txt'

# --- push pinned args + env (app still up; no restart needed for the save) --
Write-Output '--- push args ---'
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File 'D:\AIProjects\PS5LM\push-args.ps1' -LocalFile $argsFile
Write-Output '--- push env ---'
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File 'D:\AIProjects\PS5LM\push-env.ps1' -LocalFile $envFile

# --- quit ------------------------------------------------------------------
Write-Output '--- quit ---'
& curl.exe --noproxy '*' --silent -X POST "$base/api/text/create?path=%2Fdata%2FPS5LM&name=quit" | Out-Null
$down = $false
$deadline = (Get-Date).AddMinutes(3)
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 3
    $code = & curl.exe --noproxy '*' -s -o NUL -w '%{http_code}' --max-time 5 "$api/health"
    if ($code -ne '200') { $down = $true; break }
}
if (-not $down) { throw 'app did not end within 3 min' }
Start-Sleep -Seconds 3
Write-Output 'app down'

# --- upload prod eboot (overwrite=1) ---------------------------------------
$size = $prodSize
$relName = 'eboot.bin'
$prepBody = 'path=' + [uri]::EscapeDataString($dest) + '&src=' + [uri]::EscapeDataString($relName) +
            '&total=' + $size + '&count=1&rels=' + [uri]::EscapeDataString($relName) +
            '&sizes=' + $size + '&overwrite=1'
$prepRaw = & curl.exe --noproxy '*' --fail --silent --show-error -X POST "$base/api/upload/prepare" `
    -H 'Content-Type: application/x-www-form-urlencoded' --data $prepBody
$prep = $prepRaw | ConvertFrom-Json
if ($null -eq $prep.task_id) { throw "prepare failed: $prepRaw" }
$taskId = $prep.task_id
$destEnc = [uri]::EscapeDataString($dest)
try {
    & curl.exe --noproxy '*' --fail --silent --show-error --max-time 1800 -X POST "$base/api/upload-file" `
        -H 'Content-Type: application/octet-stream' -H "X-WFM-Task-ID: $taskId" -H "X-WFM-Path: $destEnc" `
        -H "X-WFM-Rel: $relName" -H "X-WFM-Size: $size" -H "X-WFM-Overwrite: 1" --upload-file $prodEboot
    if ($LASTEXITCODE -ne 0) { throw "upload-file failed, curl exit $LASTEXITCODE" }
    & curl.exe --noproxy '*' --fail --silent --show-error -X POST "$base/api/upload/finish?task_id=$taskId" | Out-Null
} catch {
    & curl.exe --noproxy '*' --silent -X POST "$base/api/cancel?id=$taskId" | Out-Null
    & curl.exe --noproxy '*' --silent -X POST "$base/api/upload/finish?task_id=$taskId" | Out-Null
    throw
}
Write-Output "uploaded: $relName -> $dest (overwrite=1)"

# --- relaunch --------------------------------------------------------------
Write-Output '--- launch-elf ---'
& curl.exe --noproxy '*' --silent -X POST "$base/api/launch-elf" `
    -H 'Content-Type: application/x-www-form-urlencoded' `
    --data 'path=%2Fdata%2FPS5LM%2Flaunch-PPSA99575.elf' | Out-Null
$up = $false
$deadline = (Get-Date).AddMinutes(8)
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 10
    $code = & curl.exe --noproxy '*' -s -o NUL -w '%{http_code}' --max-time 5 "$api/health"
    if ($code -eq '200') { $up = $true; break }
}
if (-not $up) { Write-Output 'SERVER DID NOT COME UP - manual intervention needed'; exit 2 }
Start-Sleep -Seconds 3
Write-Output 'server healthy'

# --- verify identity + smoke ----------------------------------------------
$listing = & curl.exe --noproxy '*' --silent -G "$base/api/list" --data-urlencode "path=$dest"
$e = ($listing | ConvertFrom-Json).entries | Where-Object { $_.name -eq 'eboot.bin' }
if ($e.size -ne $prodSize) { throw "remote eboot size wrong: $($e.size) != $prodSize" }
Write-Output "console eboot: $($e.size) B (expect $prodSize)"

$rbArgs = & curl.exe --noproxy '*' -s -G "$base/api/text" --data-urlencode 'path=/data/PS5LM/app-args.txt'
$rbEnv  = & curl.exe --noproxy '*' -s -G "$base/api/text" --data-urlencode 'path=/data/PS5LM/env.txt'
if (($rbArgs -join "`n") -notmatch '(?s)-ub\s+512') { Write-Output 'WARN: args readback lacks -ub 512' }
if (($rbArgs -join "`n") -match 'sys-cache-mib')    { Write-Output 'WARN: args still carry --sys-cache-mib' }
if ($rbEnv -notmatch 'COMPACT_KPOOL=1')             { Write-Output 'WARN: env lost COMPACT_KPOOL' }
if ($rbEnv -match 'QSA_NVME_KV')                    { Write-Output 'WARN: env still carries QSA_NVME_KV' }
Write-Output "args readback: $((($rbArgs | Select-Object -Last 6) -join ' '))"
Write-Output "env readback: $($rbEnv -join ' | ')"

$smokePayload = 'D:\AIProjects\PS5LM\smoke-payload.json'
Set-Content -Path $smokePayload -Encoding ASCII -NoNewline `
    -Value '{"messages":[{"role":"user","content":"Reply with exactly: ready"}],"max_tokens":8,"temperature":0}'
$smoke = & curl.exe --noproxy '*' -s --max-time 180 "$api/v1/chat/completions" `
    -H 'Content-Type: application/json' --data-binary "@$smokePayload"
Write-Output "smoke: $($smoke.Substring(0, [Math]::Min(160, $smoke.Length)))"
if ($smoke -match '"object":"chat.completion"') {
    Write-Output 'ROLLBACK COMPLETE: prod 680d46f2 + ub512 args + COMPACT_KPOOL-only env, healthy'
} else { Write-Output 'WARN: unexpected smoke response'; exit 3 }
