param(
    [Parameter(Mandatory = $true)][int]$MoeMiB,   # target --moe-cache-mib value
    [switch]$Execute
)
# Bumps --moe-cache-mib on the PS5 server (base = current production c98k args),
# guarded restart, verifies boot + grabs pool-free@ready. Auto-restores production
# args if the server fails to come up.
$ErrorActionPreference = 'Stop'
$base = 'http://192.168.1.44:8888'
$prodBase = 'D:\AIProjects\PS5LM\qwen4-app-args.c98k.txt'   # current production (98304, moe 6656)
$outPath = "D:\AIProjects\PS5LM\qwen4-app-args.moe$MoeMiB.txt"

# --- build the variant args ---
$lines = [System.IO.File]::ReadAllLines($prodBase)
$idx = [array]::IndexOf($lines, '--moe-cache-mib')
if ($idx -lt 0) { throw 'no --moe-cache-mib line in production args' }
$oldVal = $lines[$idx + 1]
$new = @($lines)
$new[$idx + 1] = [string]$MoeMiB
$text = [string]::Join("`n", $new) + "`n"
[System.IO.File]::WriteAllText($outPath, $text, (New-Object System.Text.UTF8Encoding($false)))
$b = [System.IO.File]::ReadAllBytes($outPath)
$newLines = [System.IO.File]::ReadAllLines($outPath)
if ($newLines.Count -ne $lines.Count) { throw 'line count changed' }
$mismatch = 0
for ($i = 0; $i -lt $lines.Count; $i++) {
    if ($newLines[$i] -cne $lines[$i]) { $mismatch++; if ($i -ne $idx + 1) { throw "unexpected line change at $i" } }
}
if ($mismatch -ne 1) { throw "expected 1 changed line, got $mismatch" }
if (($b | Where-Object { $_ -eq 13 }).Count -ne 0) { throw 'CR in args file' }
Write-Output ("variant built: moe-cache {0} -> {1} MiB, {2} bytes, 1 line changed" -f $oldVal, $MoeMiB, $b.Length)
if (-not $Execute) { Write-Output 'DRY RUN - pass -Execute to run'; exit 0 }

function Upload-Args($path, $label) {
    $size = (Get-Item -LiteralPath $path).Length
    $prepBody = 'path=' + [uri]::EscapeDataString('/data/PS5LM') + '&src=app-args.txt&total=' + $size + '&count=1&rels=app-args.txt&sizes=' + $size + '&overwrite=1'
    $prepRaw = & curl.exe --noproxy '*' --fail --silent --show-error -X POST "$base/api/upload/prepare" -H 'Content-Type: application/x-www-form-urlencoded' --data $prepBody
    $prep = $prepRaw | ConvertFrom-Json
    if ($null -eq $prep.task_id) { throw "prepare failed for ${label}: $prepRaw" }
    $taskId = $prep.task_id
    try {
        & curl.exe --noproxy '*' --fail --silent --show-error --max-time 300 -X POST "$base/api/upload-file" -H 'Content-Type: application/octet-stream' -H "X-WFM-Task-ID: $taskId" -H 'X-WFM-Path: %2Fdata%2FPS5LM' -H 'X-WFM-Rel: app-args.txt' -H "X-WFM-Size: $size" -H 'X-WFM-Overwrite: 1' --upload-file $path
        if ($LASTEXITCODE -ne 0) { throw "upload-file failed for $label, curl exit $LASTEXITCODE" }
        & curl.exe --noproxy '*' --fail --silent --show-error -X POST "$base/api/upload/finish?task_id=$taskId" | Out-Null
    } catch {
        & curl.exe --noproxy '*' --silent -X POST "$base/api/cancel?id=$taskId" | Out-Null
        & curl.exe --noproxy '*' --silent -X POST "$base/api/upload/finish?task_id=$taskId" | Out-Null
        throw
    }
    Write-Output "uploaded: $label ($size bytes)"
}

function Wait-Health($minutes) {
    $deadline = (Get-Date).AddMinutes($minutes)
    while ((Get-Date) -lt $deadline) {
        Start-Sleep -Seconds 10
        $code = & curl.exe --noproxy '*' -s -o NUL -w '%{http_code}' --max-time 5 'http://192.168.1.44:8081/health'
        if ($code -eq '200') { return $true }
    }
    return $false
}

function Guarded-Restart($argsPath, $label) {
    # quit
    $createRaw = & curl.exe --noproxy '*' --silent -X POST "$base/api/text/create?path=%2Fdata%2FPS5LM&name=quit"
    $l0 = & curl.exe --noproxy '*' --silent -G "$base/api/list" --data-urlencode 'path=/data/PS5LM'
    if (-not (($l0 | ConvertFrom-Json).entries | Where-Object { $_.name -eq 'quit' })) { throw 'quit file not created - aborting, nothing touched' }
    $down = $false
    $deadline = (Get-Date).AddMinutes(3)
    while ((Get-Date) -lt $deadline) {
        Start-Sleep -Seconds 3
        $code = & curl.exe --noproxy '*' -s -o NUL -w '%{http_code}' --max-time 5 'http://192.168.1.44:8081/health'
        if ($code -ne '200') { $down = $true; break }
    }
    if (-not $down) { throw 'app did not end within 3 min' }
    Start-Sleep -Seconds 3
    # stale-quit guard
    $l1 = & curl.exe --noproxy '*' --silent -G "$base/api/list" --data-urlencode 'path=/data/PS5LM'
    if (($l1 | ConvertFrom-Json).entries | Where-Object { $_.name -eq 'quit' }) {
        Write-Output 'WARNING: stale quit file - deleting'
        & curl.exe --noproxy '*' --silent -X POST "$base/api/delete" -H 'Content-Type: application/x-www-form-urlencoded' --data 'paths=%2Fdata%2FPS5LM%2Fquit' | Out-Null
    }
    Upload-Args $argsPath $label
    # readback verify
    $rbFile = 'D:\AIProjects\PS5LM\backup-console-pre-cd\readback-moe.txt'
    & curl.exe --noproxy '*' --silent -G "$base/api/text" --data-urlencode 'path=/data/PS5LM/app-args.txt' -o $rbFile
    $rb = [System.IO.File]::ReadAllBytes($rbFile)
    $lb = [System.IO.File]::ReadAllBytes($argsPath)
    $same = ($rb.Length -eq $lb.Length)
    if ($same) { for ($i = 0; $i -lt $lb.Length; $i++) { if ($rb[$i] -ne $lb[$i]) { $same = $false; break } } }
    if (-not $same) { throw 'args readback mismatch' }
    Write-Output 'args readback: byte-for-byte match'
    $launchRaw = & curl.exe --noproxy '*' --silent -X POST "$base/api/launch-elf" -H 'Content-Type: application/x-www-form-urlencoded' --data 'path=%2Fdata%2FPS5LM%2Flaunch-PPSA99575.elf'
    Write-Output "launch: $launchRaw"
    return (Wait-Health 8)
}

# --- deploy variant ---
Write-Output '=== restarting with moe-cache variant ==='
$up = Guarded-Restart $outPath "moe$MoeMiB args"
if (-not $up) {
    Write-Output 'VARIANT FAILED TO BOOT - auto-restoring production args'
    $null = Guarded-Restart $prodBase 'production c98k args (restore)'
    Write-Output ("restore booted: {0}" -f $up)
    exit 2
}

# --- verify + measure ---
Start-Sleep -Seconds 3
$appLog = & curl.exe --noproxy '*' --silent -G "$base/api/text" --data-urlencode 'path=/data/PS5LM/app.log'
$readyLine = ($appLog -split "`n" | Select-String -Pattern 'memory when ready' | Select-Object -Last 1).Line
Write-Output "READY LINE: $readyLine"
if ($readyLine -match 'pool free ([\d.]+) GiB') {
    $free = [double]$Matches[1]
    Write-Output ("POOL FREE @ready: {0} GiB" -f $free)
    Add-Content -Path D:\AIProjects\PS5LM\step3-results.txt -Value ("{0}  free@ready={1} GiB  ({2})" -f (Get-Date -Format 'yyyy-MM-dd HH:mm'), $free, $readyLine.Substring(0, [Math]::Min(120, $readyLine.Length)))
} else { Write-Output 'WARN: could not parse pool free from ready line' }
if ($appLog -match 'quit requested') { Write-Output 'WARN: quit requested seen' }
$llamaLog = & curl.exe --noproxy '*' --silent -G "$base/api/text" --data-urlencode 'path=/data/PS5LM/llama.log'
if ($llamaLog -match 'n_ctx_slot = 98304') { Write-Output 'n_ctx_slot = 98304 confirmed' } else { Write-Output 'WARN: n_ctx_slot unexpected - inspect' }
Set-Content -Path D:\AIProjects\PS5LM\smoke-payload.json -Value '{"messages":[{"role":"user","content":"Reply with exactly: ready"}],"max_tokens":64,"temperature":0}' -Encoding ASCII -NoNewline
$smoke = & curl.exe --noproxy '*' --silent --max-time 180 'http://192.168.1.44:8081/v1/chat/completions' -H 'Content-Type: application/json' --data-binary '@D:\AIProjects\PS5LM\smoke-payload.json'
if ($smoke -match '"object":"chat.completion"') { Write-Output 'smoke chat: OK' } else { Write-Output "smoke UNEXPECTED: $smoke"; exit 3 }
Write-Output "VARIANT READY: moe-cache=$MoeMiB - now run: node depth-proper.js moe$MoeMiB"
