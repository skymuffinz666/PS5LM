$ErrorActionPreference = 'Stop'
$base = 'http://192.168.1.44:8888'
$name = 'ps5lm-app-v0.11.1.zip'
$local = Join-Path 'D:\AIProjects\PS5LM' $name
$destDir = '/data/PS5LM'
$expectedSize = 35471568
$expectedSha = '8eae665fc26ec265c1fc028b45641de8ac3d2c0f0d556b0180fe920c61535b01'

# 1. Verify local file before touching the console
$item = Get-Item -LiteralPath $local
if ($item.Length -ne $expectedSize) { throw "Local size mismatch: $($item.Length) != $expectedSize" }
$hash = (Get-FileHash -Algorithm SHA256 $local).Hash.ToLowerInvariant()
if ($hash -ne $expectedSha) { throw "Local sha256 mismatch: $hash" }
Write-Output "local verified: $expectedSize bytes, sha256 $hash"

# 2. Prepare an upload task (urlencoded form, matching the client's apiForm)
$prepBody = 'path=' + [uri]::EscapeDataString($destDir) +
    '&src=' + [uri]::EscapeDataString($name) +
    '&total=' + $expectedSize +
    '&count=1' +
    '&rels=' + [uri]::EscapeDataString($name) +
    '&sizes=' + $expectedSize +
    '&overwrite=0'
$prepRaw = & curl.exe --noproxy '*' --fail --silent --show-error -X POST "$base/api/upload/prepare" -H 'Content-Type: application/x-www-form-urlencoded' --data $prepBody
$prep = $prepRaw | ConvertFrom-Json
if (-not $prep.task_id -and $prep.task_id -ne 0) { throw "prepare did not return a task id: $prepRaw" }
$taskId = $prep.task_id
Write-Output "upload task prepared: $taskId"

try {
    # 3. Stream the file (overwrite=0: fail loudly if something is already there)
    $destEnc = [uri]::EscapeDataString($destDir)
    & curl.exe --noproxy '*' --fail --silent --show-error --max-time 1800 -X POST "$base/api/upload-file" -H 'Content-Type: application/octet-stream' -H "X-WFM-Task-ID: $taskId" -H "X-WFM-Path: $destEnc" -H "X-WFM-Rel: $name" -H "X-WFM-Size: $expectedSize" -H 'X-WFM-Overwrite: 0' --upload-file "$local"
    if ($LASTEXITCODE -ne 0) { throw "upload-file failed, curl exit $LASTEXITCODE" }
    Write-Output 'upload acknowledged by console'

    # 4. Finish the task
    $finRaw = & curl.exe --noproxy '*' --fail --silent --show-error -X POST "$base/api/upload/finish?task_id=$taskId"
    Write-Output "finish: $finRaw"
} catch {
    & curl.exe --noproxy '*' --silent -X POST "$base/api/cancel?id=$taskId" | Out-Null
    & curl.exe --noproxy '*' --silent -X POST "$base/api/upload/finish?task_id=$taskId" | Out-Null
    throw
}

# 5. Verify the remote size via the directory listing
Start-Sleep -Seconds 2
$listing = & curl.exe --noproxy '*' --silent -G "$base/api/list" --data-urlencode 'path=/data/PS5LM'
$entry = ($listing | ConvertFrom-Json).entries | Where-Object { $_.name -eq $name }
if (-not $entry) { throw 'zip not found in listing after upload' }
if ($entry.size -ne $expectedSize) { throw "remote size mismatch: $($entry.size) != $expectedSize" }
Write-Output "remote verified: $name $($entry.size) bytes at $destDir"
Write-Output 'v0.11.1 zip upload complete'
