$ErrorActionPreference = 'Stop'
$base = 'http://192.168.1.44:8888'
$name = 'launch-PPSA99575.elf'
$local = 'D:\AIProjects\PS5LM\deploy-v0.11.1\' + $name
$destDir = '/data/PS5LM'
$expectedSize = 110272
$expectedSha = '8c49a6ed3457d088856926b16fde27d8598606ca96c63a43784323641dd03340'

$item = Get-Item -LiteralPath $local
if ($item.Length -ne $expectedSize) { throw "Local size mismatch: $($item.Length) != $expectedSize" }
$hash = (Get-FileHash -Algorithm SHA256 $local).Hash.ToLowerInvariant()
if ($hash -ne $expectedSha) { throw "Local sha256 mismatch: $hash" }
Write-Output "local verified: $expectedSize bytes"

$prepBody = 'path=' + [uri]::EscapeDataString($destDir) +
    '&src=' + [uri]::EscapeDataString($name) +
    '&total=' + $expectedSize +
    '&count=1' +
    '&rels=' + [uri]::EscapeDataString($name) +
    '&sizes=' + $expectedSize +
    '&overwrite=0'
$prepRaw = & curl.exe --noproxy '*' --fail --silent --show-error -X POST "$base/api/upload/prepare" -H 'Content-Type: application/x-www-form-urlencoded' --data $prepBody
$prep = $prepRaw | ConvertFrom-Json
if ($prep.task_id -ne $prep.task_id -or $null -eq $prep.task_id) { throw "prepare did not return a task id: $prepRaw" }
$taskId = $prep.task_id
Write-Output "upload task prepared: $taskId"

try {
    $destEnc = [uri]::EscapeDataString($destDir)
    & curl.exe --noproxy '*' --fail --silent --show-error --max-time 600 -X POST "$base/api/upload-file" -H 'Content-Type: application/octet-stream' -H "X-WFM-Task-ID: $taskId" -H "X-WFM-Path: $destEnc" -H "X-WFM-Rel: $name" -H "X-WFM-Size: $expectedSize" -H 'X-WFM-Overwrite: 0' --upload-file "$local"
    if ($LASTEXITCODE -ne 0) { throw "upload-file failed, curl exit $LASTEXITCODE" }
    $finRaw = & curl.exe --noproxy '*' --fail --silent --show-error -X POST "$base/api/upload/finish?task_id=$taskId"
    Write-Output "finish: $finRaw"
} catch {
    & curl.exe --noproxy '*' --silent -X POST "$base/api/cancel?id=$taskId" | Out-Null
    & curl.exe --noproxy '*' --silent -X POST "$base/api/upload/finish?task_id=$taskId" | Out-Null
    throw
}

Start-Sleep -Seconds 1
$listing = & curl.exe --noproxy '*' --silent -G "$base/api/list" --data-urlencode 'path=/data/PS5LM'
$entry = ($listing | ConvertFrom-Json).entries | Where-Object { $_.name -eq $name }
if (-not $entry) { throw 'launch elf not found in listing after upload' }
if ($entry.size -ne $expectedSize) { throw "remote size mismatch: $($entry.size)" }
Write-Output "remote verified: $name $($entry.size) bytes at $destDir (phase A complete)"
