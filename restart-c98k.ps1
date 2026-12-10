$ErrorActionPreference = 'Stop'
$base = 'http://192.168.1.44:8888'

# --- phase 0a: validate opencode.json still parses ---
$oc = Get-Content C:\Users\skyla\.config\opencode\opencode.json -Raw | ConvertFrom-Json
$lim = $oc.providers.ps5.models.'qwen4-35b-a3b-iq2-xxs'.limit
Write-Output ("opencode.json OK: context={0} input={1} output={2}" -f $lim.context, $lim.input, $lim.output)
if ($lim.context -ne 98304) { throw 'opencode.json context is not 98304' }

# --- phase 0b: build the 98k args file from the canonical combo ---
$lines = [System.IO.File]::ReadAllLines('D:\AIProjects\PS5LM\qwen4-app-args.combo.txt')
$idx = [array]::IndexOf($lines, '-c')
if ($idx -lt 0) { throw 'no -c line in combo args' }
if ($lines[$idx + 1] -ne '131072') { throw "unexpected value after -c: $($lines[$idx + 1])" }
$new = @($lines)
$new[$idx + 1] = '98304'
$text = [string]::Join("`n", $new) + "`n"
$outPath = 'D:\AIProjects\PS5LM\qwen4-app-args.c98k.txt'
[System.IO.File]::WriteAllText($outPath, $text, (New-Object System.Text.UTF8Encoding($false)))
$b = [System.IO.File]::ReadAllBytes($outPath)
$oldLines = [System.IO.File]::ReadAllLines('D:\AIProjects\PS5LM\qwen4-app-args.combo.txt')
if ($new.Count -ne $oldLines.Count) { throw "line count changed: $($new.Count) vs $($oldLines.Count)" }
$mismatch = 0
for ($i = 0; $i -lt $oldLines.Count; $i++) { if ($new[$i] -cne $oldLines[$i]) { $mismatch++; if ($i -ne $idx + 1) { throw "unexpected line change at $i : '$($oldLines[$i])' -> '$($new[$i])'" } } }
if ($mismatch -ne 1) { throw "expected exactly 1 changed line, got $mismatch" }
if (($b | Where-Object { $_ -eq 13 }).Count -ne 0) { throw 'CR in args file' }
Write-Output ("args built: {0} bytes (combo 358 - 1 digit), exactly 1 line changed: -c value 131072 -> 98304" -f $b.Length)

# --- phase 1: quit ---
Write-Output '=== quit ==='
$createRaw = & curl.exe --noproxy '*' --silent -X POST "$base/api/text/create?path=%2Fdata%2FPS5LM&name=quit"
Write-Output "create: $createRaw"
$l0 = & curl.exe --noproxy '*' --silent -G "$base/api/list" --data-urlencode 'path=/data/PS5LM'
if (-not (($l0 | ConvertFrom-Json).entries | Where-Object { $_.name -eq 'quit' })) { throw 'quit file not created - aborting, nothing touched' }

# --- phase 2: wait for down ---
Write-Output '=== waiting for app to end ==='
$down = $false
$deadline = (Get-Date).AddMinutes(3)
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 3
    $code = & curl.exe --noproxy '*' -s -o NUL -w '%{http_code}' --max-time 5 'http://192.168.1.44:8081/health'
    if ($code -ne '200') { $down = $true; Write-Output "down (probe: $code)"; break }
}
if (-not $down) { throw 'app did not end within 3 min - aborting, nothing touched' }
Start-Sleep -Seconds 3

# --- phase 3: stale-quit guard ---
$l1 = & curl.exe --noproxy '*' --silent -G "$base/api/list" --data-urlencode 'path=/data/PS5LM'
if (($l1 | ConvertFrom-Json).entries | Where-Object { $_.name -eq 'quit' }) {
    Write-Output 'WARNING: stale quit file present after app end - deleting before launch'
    & curl.exe --noproxy '*' --silent -X POST "$base/api/delete" -H 'Content-Type: application/x-www-form-urlencoded' --data 'paths=%2Fdata%2FPS5LM%2Fquit' | Out-Null
} else { Write-Output 'quit file consumed by app - clean' }

# --- phase 4: upload new args ---
Write-Output '=== uploading 98k args ==='
$size = $b.Length
$prepBody = 'path=' + [uri]::EscapeDataString('/data/PS5LM') + '&src=app-args.txt&total=' + $size + '&count=1&rels=app-args.txt&sizes=' + $size + '&overwrite=1'
$prepRaw = & curl.exe --noproxy '*' --fail --silent --show-error -X POST "$base/api/upload/prepare" -H 'Content-Type: application/x-www-form-urlencoded' --data $prepBody
$prep = $prepRaw | ConvertFrom-Json
if ($null -eq $prep.task_id) { throw "prepare failed: $prepRaw" }
$taskId = $prep.task_id
try {
    & curl.exe --noproxy '*' --fail --silent --show-error --max-time 300 -X POST "$base/api/upload-file" -H 'Content-Type: application/octet-stream' -H "X-WFM-Task-ID: $taskId" -H 'X-WFM-Path: %2Fdata%2FPS5LM' -H 'X-WFM-Rel: app-args.txt' -H "X-WFM-Size: $size" -H 'X-WFM-Overwrite: 1' --upload-file $outPath
    if ($LASTEXITCODE -ne 0) { throw "upload-file failed, curl exit $LASTEXITCODE" }
    & curl.exe --noproxy '*' --fail --silent --show-error -X POST "$base/api/upload/finish?task_id=$taskId" | Out-Null
} catch {
    & curl.exe --noproxy '*' --silent -X POST "$base/api/cancel?id=$taskId" | Out-Null
    & curl.exe --noproxy '*' --silent -X POST "$base/api/upload/finish?task_id=$taskId" | Out-Null
    throw
}
& curl.exe --noproxy '*' --silent -G "$base/api/text" --data-urlencode 'path=/data/PS5LM/app-args.txt' -o 'D:\AIProjects\PS5LM\backup-console-pre-cd\readback-c98k.txt'
$rb = [System.IO.File]::ReadAllBytes('D:\AIProjects\PS5LM\backup-console-pre-cd\readback-c98k.txt')
$same = ($rb.Length -eq $b.Length)
if ($same) { for ($i = 0; $i -lt $b.Length; $i++) { if ($rb[$i] -ne $b[$i]) { $same = $false; break } } }
if (-not $same) { throw 'args readback mismatch - aborting before launch' }
Write-Output 'args uploaded + readback byte-for-byte match'

# --- phase 5: launch ---
Write-Output '=== launch ==='
$launchRaw = & curl.exe --noproxy '*' --silent -X POST "$base/api/launch-elf" -H 'Content-Type: application/x-www-form-urlencoded' --data 'path=%2Fdata%2FPS5LM%2Flaunch-PPSA99575.elf'
Write-Output "launch: $launchRaw"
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
    Write-Output ($logTail -split "`n" | Select-Object -Last 25)
    exit 2
}

# --- phase 6: verify ---
Start-Sleep -Seconds 3
$llamaLog = & curl.exe --noproxy '*' --silent -G "$base/api/text" --data-urlencode 'path=/data/PS5LM/llama.log'
[System.IO.File]::WriteAllText('D:\AIProjects\PS5LM\variant-logs\post-c98k-boot-llama.log', $llamaLog)
if ($llamaLog -match 'n_ctx_slot = 98304') { Write-Output 'VERIFIED: n_ctx_slot = 98304 in llama.log' }
elseif ($llamaLog -match 'n_ctx_slot = (\d+)') { Write-Output ("UNEXPECTED: n_ctx_slot = " + $Matches[1]); exit 3 }
else { Write-Output 'WARN: no n_ctx_slot line found - inspect llama.log' }
$appLog = & curl.exe --noproxy '*' --silent -G "$base/api/text" --data-urlencode 'path=/data/PS5LM/app.log'
if ($appLog -match 'app-args\.txt overrides the planner') { Write-Output 'app.log: override line confirmed' }
if ($appLog -match 'quit requested') { Write-Output 'WARN: quit requested in current app.log' }
Set-Content -Path D:\AIProjects\PS5LM\smoke-payload.json -Value '{"messages":[{"role":"user","content":"Reply with exactly: ready"}],"max_tokens":64,"temperature":0}' -Encoding ASCII -NoNewline
$smoke = & curl.exe --noproxy '*' --silent --max-time 180 'http://192.168.1.44:8081/v1/chat/completions' -H 'Content-Type: application/json' --data-binary '@D:\AIProjects\PS5LM\smoke-payload.json'
if ($smoke -match '"object":"chat.completion"') { Write-Output 'smoke chat: OK' } else { Write-Output "smoke chat UNEXPECTED: $smoke"; exit 3 }
Write-Output 'RESTART COMPLETE: server on -c 98304, opencode limit 98304/90112/8192'
