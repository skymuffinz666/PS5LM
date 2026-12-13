# tmp-dflash-upload.ps1 - upload the DFlash2 drafter GGUFs to the console.
# Proven upload/prepare -> upload-file -> upload/finish flow (deploy-162.ps1
# pattern). Dest: /data/PS5LM/models, overwrite allowed (idempotent re-runs).
# Usage: powershell -File ops/tmp-dflash-upload.ps1 [-Execute]
param([switch]$Execute)
$ErrorActionPreference = 'Stop'
$base = 'http://192.168.1.44:8888'
$dest = '/data/PS5LM/models'
$files = @(
    'D:\AIProjects\PS5LM\models\dflash-Qwen4-35B-A3B-Q8_0.gguf',
    'D:\AIProjects\PS5LM\models\dflash-Qwen4-35B-A3B-Q4_K_M.gguf'
)
function Upload-One($local) {
    $relName = [System.IO.Path]::GetFileName($local)
    $size = (Get-Item -LiteralPath $local).Length
    $prepBody = 'path=' + [uri]::EscapeDataString($dest) +
        '&src=' + [uri]::EscapeDataString($relName) +
        '&total=' + $size + '&count=1' +
        '&rels=' + [uri]::EscapeDataString($relName) +
        '&sizes=' + $size + '&overwrite=true'
    $prepRaw = & curl.exe --noproxy '*' --fail --silent --show-error -X POST "$base/api/upload/prepare" -H 'Content-Type: application/x-www-form-urlencoded' --data $prepBody
    $prep = $prepRaw | ConvertFrom-Json
    if ($null -eq $prep.task_id) { throw "prepare failed for $relName : $prepRaw" }
    $taskId = $prep.task_id
    $destEnc = [uri]::EscapeDataString($dest)
    try {
        & curl.exe --noproxy '*' --fail --silent --show-error --max-time 3600 -X POST "$base/api/upload-file" -H 'Content-Type: application/octet-stream' -H "X-WFM-Task-ID: $taskId" -H "X-WFM-Path: $destEnc" -H "X-WFM-Rel: $relName" -H "X-WFM-Size: $size" -H 'X-WFM-Overwrite: true' --upload-file $local
        if ($LASTEXITCODE -ne 0) { throw "upload-file failed for $relName, curl exit $LASTEXITCODE" }
        & curl.exe --noproxy '*' --fail --silent --show-error -X POST "$base/api/upload/finish?task_id=$taskId" | Out-Null
    } catch {
        & curl.exe --noproxy '*' --silent -X POST "$base/api/cancel?id=$taskId" | Out-Null
        & curl.exe --noproxy '*' --silent -X POST "$base/api/upload/finish?task_id=$taskId" | Out-Null
        throw
    }
    Write-Output "uploaded: $relName ($size bytes) -> $dest"
}
foreach ($f in $files) {
    if (-not (Test-Path -LiteralPath $f)) { throw "missing local file: $f" }
    if (-not $Execute) { Write-Output "DRY $f"; continue }
    Upload-One $f
}
if ($Execute) {
    $e = Invoke-RestMethod -Uri ('http://192.168.1.44:8888/api/list?path=' + [uri]::EscapeDataString($dest)) -TimeoutSec 12
    $e.entries | ForEach-Object { Write-Output ("console: " + $_.name + "  " + $_.length) }
}
