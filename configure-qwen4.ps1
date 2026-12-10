$ErrorActionPreference = 'Stop'
$base = 'http://192.168.1.44:8888'
$dir = '/data/PS5LM'
$local = 'D:\AIProjects\PS5LM\qwen4-app-args.txt'

# Refuse to touch an existing config.
$probe = & curl.exe --noproxy '*' -s -w '|%{http_code}' -G "$base/api/text" --data-urlencode "path=$dir/app-args.txt"
$code = ($probe -split '\|')[-1]
if ($code -eq '200') { throw 'app-args.txt already exists on the console; refusing to overwrite. Back it up first.' }
if ($code -ne '404') { throw "unexpected probe status $code" }
Write-Output 'probe: app-args.txt absent, safe to create'

$bytes = (Get-Item -LiteralPath $local).Length
$prepared = & curl.exe --noproxy '*' -s -X POST "$base/api/upload/prepare" --data-urlencode "path=$dir" --data-urlencode 'src=app-args.txt' --data-urlencode 'total=1' --data-urlencode 'count=1' --data-urlencode 'rels=app-args.txt' --data-urlencode 'sizes=1' --data-urlencode 'overwrite=0'
$task = $prepared | ConvertFrom-Json
if (-not $task.ok) { throw "prepare failed: $prepared" }
Write-Output "prepare ok, task_id=$($task.task_id)"

& curl.exe --noproxy '*' --fail --silent --show-error --max-time 60 -X POST "$base/api/upload-file" -H 'Content-Type: application/octet-stream' -H "X-WFM-Task-ID: $($task.task_id)" -H 'X-WFM-Path: %2Fdata%2FPS5LM' -H 'X-WFM-Rel: app-args.txt' -H "X-WFM-Size: $bytes" -H 'X-WFM-Overwrite: 0' --upload-file $local
if ($LASTEXITCODE -ne 0) { throw "upload-file failed: $LASTEXITCODE" }

$finished = & curl.exe --noproxy '*' -s -X POST "$base/api/upload/finish" --data-urlencode "task_id=$($task.task_id)"
$finishJson = $finished | ConvertFrom-Json
if (-not $finishJson.ok) { throw "finish failed: $finished" }
Write-Output 'upload finished'

$remote = & curl.exe --noproxy '*' -s -G "$base/api/text" --data-urlencode "path=$dir/app-args.txt"
$localText = [System.IO.File]::ReadAllText($local)
if ($remote -ne $localText) { throw "readback mismatch`nremote:`n$remote" }
Write-Output 'readback matches local file'
Write-Output $remote
