$ErrorActionPreference = 'Stop'
$base = 'http://192.168.1.44:8888'
$taskId = 3
$files = @(
    @{ Name = 'Qwen4-35B-A3B-UD-IQ2_XXS-00001-of-00002.gguf'; Size = 11876524128 },
    @{ Name = 'Qwen4-35B-A3B-UD-IQ2_XXS-00002-of-00002.gguf'; Size = 11520258240 }
)
foreach ($file in $files) {
    $path = Join-Path 'D:\AIProjects\PS5LM\models' $file.Name
    if ((Get-Item -LiteralPath $path).Length -ne $file.Size) { throw "Unexpected local size: $path" }
    & curl.exe --noproxy '*' --fail --silent --show-error --max-time 7200 -X POST "$base/api/upload-file" -H 'Content-Type: application/octet-stream' -H "X-WFM-Task-ID: $taskId" -H 'X-WFM-Path: %2Fdata%2FPS5LM%2Fmodels' -H "X-WFM-Rel: $([uri]::EscapeDataString($file.Name))" -H "X-WFM-Size: $($file.Size)" -H 'X-WFM-Overwrite: 0' --upload-file "$path"
    if ($LASTEXITCODE -ne 0) { throw "Upload failed for $($file.Name), curl exit $LASTEXITCODE" }
    Write-Output "Uploaded and acknowledged: $($file.Name)"
}
$task = Invoke-RestMethod -Method Post "$base/api/upload/finish?task_id=$taskId"
if (-not $task.ok) { throw 'Upload finish was not acknowledged' }
$task | ConvertTo-Json -Depth 10
