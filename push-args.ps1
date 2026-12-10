param(
    [Parameter(Mandatory = $true)][string]$LocalFile,
    [string]$ExpectedSha   # optional: verify the readback matches this sha256
)
$ErrorActionPreference = 'Stop'
$base = 'http://192.168.1.44:8888'
$encodedPath = '%2Fdata%2FPS5LM%2Fapp-args.txt'

# Current version for optimistic concurrency.
$headers = & curl.exe --noproxy '*' -s -D - -o D:\AIProjects\PS5LM\remote-args-current.txt -G "$base/api/text" --data-urlencode 'path=/data/PS5LM/app-args.txt'
$versionLine = $headers | Select-String -Pattern 'X-Text-Version:'
if (-not $versionLine) { throw 'no X-Text-Version header' }
$version = ($versionLine.ToString().Split(':')[1]).Trim()
Write-Output "current version: $version"

$saved = & curl.exe --noproxy '*' -s -X POST "$base/api/text/save?path=$encodedPath&version=$version" -H 'Content-Type: text/plain; charset=utf-8' --data-binary "@$LocalFile"
Write-Output "save response: $saved"
$savedJson = $saved | ConvertFrom-Json
if (-not $savedJson.ok) { throw "save failed: $saved" }

$remoteFile = 'D:\AIProjects\PS5LM\remote-args-readback.txt'
& curl.exe --noproxy '*' -s -G "$base/api/text" --data-urlencode 'path=/data/PS5LM/app-args.txt' -o $remoteFile
$localHash = (Get-FileHash $LocalFile).Hash
$remoteHash = (Get-FileHash $remoteFile).Hash
if ($localHash -ne $remoteHash) { throw "readback hash mismatch: local $localHash remote $remoteHash" }
if ($ExpectedSha -and $localHash -ne $ExpectedSha) { throw "local file sha mismatch: got $localHash expected $ExpectedSha" }
Write-Output "readback hash matches: $localHash ($LocalFile)"
