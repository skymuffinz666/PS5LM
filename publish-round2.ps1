$ErrorActionPreference = 'Stop'
$env:GCM_INTERACTIVE = 'never'
$env:GIT_TERMINAL_PROMPT = '0'
$base = 'http://192.168.1.44:8888'

# --- 1. console-side backup of current production args ---
$prod = 'D:\AIProjects\PS5LM\qwen4-app-args.moe7168.txt'
$size = (Get-Item $prod).Length
Write-Output ("production args: {0} bytes" -f $size)
$prepBody = 'path=' + [uri]::EscapeDataString('/data/PS5LM') + '&src=app-args.prod-98k-moe7168.txt&total=' + $size + '&count=1&rels=app-args.prod-98k-moe7168.txt&sizes=' + $size + '&overwrite=0'
$prepRaw = & curl.exe --noproxy '*' --fail --silent --show-error -X POST "$base/api/upload/prepare" -H 'Content-Type: application/x-www-form-urlencoded' --data $prepBody
$prep = $prepRaw | ConvertFrom-Json
if ($null -eq $prep.task_id) { throw "prepare failed: $prepRaw" }
$taskId = $prep.task_id
try {
    & curl.exe --noproxy '*' --fail --silent --show-error --max-time 120 -X POST "$base/api/upload-file" -H 'Content-Type: application/octet-stream' -H "X-WFM-Task-ID: $taskId" -H 'X-WFM-Path: %2Fdata%2FPS5LM' -H 'X-WFM-Rel: app-args.prod-98k-moe7168.txt' -H "X-WFM-Size: $size" -H 'X-WFM-Overwrite: 0' --upload-file $prod
    if ($LASTEXITCODE -ne 0) { throw "upload-file failed, curl exit $LASTEXITCODE" }
    & curl.exe --noproxy '*' --fail --silent --show-error -X POST "$base/api/upload/finish?task_id=$taskId" | Out-Null
    Write-Output 'console-side production args backup uploaded'
} catch {
    & curl.exe --noproxy '*' --silent -X POST "$base/api/cancel?id=$taskId" | Out-Null
    throw
}

# --- 2. repo sync + commit + push ---
$out = "protocol=https`nhost=github.com`n`n" | git credential fill 2>$null
$passLine = $out | Select-String '^password='
if (-not $passLine) { Write-Output 'NO STORED CREDENTIAL'; exit 1 }
$tok = $passLine.Line.Substring(9)
$tokFile = Join-Path $env:TEMP 'ps5lm-ghtok.txt'
try {
    [System.IO.File]::WriteAllText($tokFile, $tok)
    wsl -d Ubuntu -u skylar bash /mnt/d/AIProjects/PS5LM/publish-round2.sh
    Write-Output ("wsl exit: {0}" -f $LASTEXITCODE)
} finally {
    Remove-Item $tokFile -ErrorAction SilentlyContinue
    Write-Output ("cleanup - token file removed: {0}" -f (-not (Test-Path $tokFile)))
}
