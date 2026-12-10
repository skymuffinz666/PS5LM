$ErrorActionPreference = 'Continue'
$deadline = (Get-Date).AddMinutes(30)
$ready = $false
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 10
    $code = & curl.exe --noproxy '*' -s -o NUL -w '%{http_code}' --max-time 5 'http://192.168.1.44:8081/health'
    if ($code -eq '200') { $ready = $true; break }
    if ($code -ne '000') { Write-Output "health endpoint responding with HTTP $code (still loading?)" }
}
if ($ready) {
    Write-Output 'SERVER READY: /health returned 200'
    exit 0
}
Write-Output 'TIMEOUT: server did not become healthy in 30 minutes; dumping app.log tail'
& curl.exe --noproxy '*' -s -G 'http://192.168.1.44:8888/api/text' --data-urlencode 'path=/data/PS5LM/app.log' -o D:\AIProjects\PS5LM\ps5lm-app-watch.log
if (Test-Path D:\AIProjects\PS5LM\ps5lm-app-watch.log) {
    Get-Content D:\AIProjects\PS5LM\ps5lm-app-watch.log -Tail 40
}
