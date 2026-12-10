$ErrorActionPreference = 'Stop'
$base = 'http://192.168.1.44:8888'
$envPath = '/data/PS5LM/env.txt'

# Read current version
$nullFile = 'D:\AIProjects\PS5LM\env-readback.txt'
$version = (& curl.exe --noproxy '*' --fail --silent --show-error -D - -G "$base/api/text" --data-urlencode "path=$envPath" -o $nullFile) | Select-String -Pattern 'X-Text-Version:\s*(\S+)' | ForEach-Object { $_.Matches[0].Groups[1].Value }
Write-Output "version: $version"

# Overwrite with compact-kpool explicitly ON (= default behavior)
$tmp = 'D:\AIProjects\PS5LM\env-new.txt'
[System.IO.File]::WriteAllText($tmp, "LLAMA_COMPACT_KPOOL=1`n")
$saveRaw = & curl.exe --noproxy '*' --fail --silent --show-error -X POST "$base/api/text/save?path=$([uri]::EscapeDataString($envPath))&version=$version" -H 'Content-Type: text/plain' --data-binary "@$tmp"
Write-Output "save: $saveRaw"

# Readback verify
& curl.exe --noproxy '*' --fail --silent --show-error -G "$base/api/text" --data-urlencode "path=$envPath" -o $nullFile
$remote = Get-Content $nullFile -Raw
Write-Output "readback: [$($remote -replace "`r|`n", '|')]"
if ($remote -notmatch [regex]::Escape('LLAMA_COMPACT_KPOOL=1')) { throw 'env.txt revert verification failed' }
Write-Output 'env.txt reverted OK'
