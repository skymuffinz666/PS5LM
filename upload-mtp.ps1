$ErrorActionPreference = 'Stop'
$base = 'http://192.168.1.44:8888'
$name = 'mtp-Qwen4-35B-A3B-Q4_K.gguf'
$local = Join-Path 'D:\AIProjects\PS5LM\models' $name
$expectedSize = 1578429920
$expectedSha = '7f8c0bb48b83d2cb25bc97d1106c6d751a8be588ef8dd4a109b18b15e86e33aa'

# 1. Verify local file before touching the console
$item = Get-Item -LiteralPath $local
if ($item.Length -ne $expectedSize) { throw "Local size mismatch: $($item.Length) != $expectedSize" }
$hash = (Get-FileHash -Algorithm SHA256 $local).Hash.ToLowerInvariant()
if ($hash -ne $expectedSha) { throw "Local sha256 mismatch: $hash" }
Write-Output "local verified: $expectedSize bytes, sha256 $hash"

# 2. Prepare an upload task (urlencoded form, matching the client's apiForm)
$prepBody = 'path=' + [uri]::EscapeDataString('/data/PS5LM/models') +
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
    & curl.exe --noproxy '*' --fail --silent --show-error --max-time 7200 -X POST "$base/api/upload-file" -H 'Content-Type: application/octet-stream' -H "X-WFM-Task-ID: $taskId" -H 'X-WFM-Path: %2Fdata%2FPS5LM%2Fmodels' -H "X-WFM-Rel: $name" -H "X-WFM-Size: $expectedSize" -H 'X-WFM-Overwrite: 0' --upload-file "$local"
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
Write-Output 'MTP draft upload complete'
