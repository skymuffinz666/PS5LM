$ErrorActionPreference = 'Stop'
$base = 'http://192.168.1.44:8888'
$dest = '/data/PS5LM'
$local = 'D:\AIProjects\PS5LM\bench\bench-read-request.txt'
$relName = 'bench-read'

$size = (Get-Item -LiteralPath $local).Length
$prepBody = 'path=' + [uri]::EscapeDataString($dest) + '&src=' + [uri]::EscapeDataString($relName) +
    '&total=' + $size + '&count=1&rels=' + [uri]::EscapeDataString($relName) + '&sizes=' + $size + '&overwrite=1'
$prepRaw = & curl.exe --noproxy '*' --fail --silent --show-error -X POST "$base/api/upload/prepare" -H 'Content-Type: application/x-www-form-urlencoded' --data $prepBody
$prep = $prepRaw | ConvertFrom-Json
if ($null -eq $prep.task_id) { throw "prepare failed: $prepRaw" }
$taskId = $prep.task_id
$destEnc = [uri]::EscapeDataString($dest)
& curl.exe --noproxy '*' --fail --silent --show-error --max-time 60 -X POST "$base/api/upload-file" -H 'Content-Type: application/octet-stream' -H "X-WFM-Task-ID: $taskId" -H "X-WFM-Path: $destEnc" -H "X-WFM-Rel: $relName" -H "X-WFM-Size: $size" -H "X-WFM-Overwrite: 1" --upload-file $local | Out-Null
& curl.exe --noproxy '*' --fail --silent --show-error -X POST "$base/api/upload/finish?task_id=$taskId" | Out-Null
Write-Output "uploaded bench-read request ($size bytes)"
Start-Sleep -Seconds 2
$listening = & curl.exe --noproxy '*' --silent -G "$base/api/list" --data-urlencode "path=$dest"
$entry = ($listening | ConvertFrom-Json).entries | Where-Object { $_.name -eq 'bench-read' }
if ($entry) { Write-Output "remote bench-read: size=$($entry.size) (consumed by app => disappears or size 0)" }
else { Write-Output 'bench-read not in listing (already consumed by the app poller - good)' }
