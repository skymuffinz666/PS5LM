$ErrorActionPreference = 'Stop'
$base = 'http://192.168.1.44:8888'
$envPath = '/data/PS5LM/env.txt'
$content = "LLAMA_COMPACT_KPOOL=0"

# 1. Create the file (client flow: /api/text/create with query params)
$createRaw = & curl.exe --noproxy '*' --fail --silent --show-error -X POST -G "$base/api/text/create" --data-urlencode "path=/data/PS5LM" --data-urlencode "name=env.txt"
Write-Output "create: $createRaw"

# 2. Read current version header
$nullFile = 'D:\AIProjects\PS5LM\env-readback.txt'
$version = (& curl.exe --noproxy '*' --fail --silent --show-error -D - -G "$base/api/text" --data-urlencode "path=$envPath" -o $nullFile) | Select-String -Pattern 'X-Text-Version:\s*(\S+)' | ForEach-Object { $_.Matches[0].Groups[1].Value }
Write-Output "version: $version"

# 3. Save content (raw body, like update-args.ps1)
$tmp = 'D:\AIProjects\PS5LM\env-new.txt'
[System.IO.File]::WriteAllText($tmp, $content + "`n")
$saveRaw = & curl.exe --noproxy '*' --fail --silent --show-error -X POST "$base/api/text/save?path=$([uri]::EscapeDataString($envPath))&version=$version" -H 'Content-Type: text/plain' --data-binary "@$tmp"
Write-Output "save: $saveRaw"

# 4. Readback verify
& curl.exe --noproxy '*' --fail --silent --show-error -G "$base/api/text" --data-urlencode "path=$envPath" -o $nullFile
$remote = Get-Content $nullFile -Raw
Write-Output "readback: [$($remote -replace "`r|`n", '|')]"
if ($remote -notmatch [regex]::Escape('LLAMA_COMPACT_KPOOL=0')) { throw 'env.txt readback verification failed' }
Write-Output 'env.txt staged OK'
