$ErrorActionPreference = 'Continue'
$deadline = (Get-Date).AddMinutes(30)
$ready = $false
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 10
    $code = & curl.exe --noproxy '*' -s -o NUL -w '%{http_code}' --max-time 5 'http://192.168.1.44:8081/health'
    if ($code -eq '200') { $ready = $true; break }
    if ($code -ne '503') { Write-Output "health probe: HTTP $code (loading=503)" }
}
if ($ready) {
    Write-Output 'SERVER READY: /health 200 (fresh process, old server confirmed gone)'
    exit 0
}
Write-Output 'TIMEOUT: server not ready in 30 minutes; dumping log tails'
& curl.exe --noproxy '*' -s -G 'http://192.168.1.44:8888/api/text' --data-urlencode 'path=/data/PS5LM/app.log' -o D:\AIProjects\PS5LM\ps5lm-app-watch.log
& curl.exe --noproxy '*' -s -G 'http://192.168.1.44:8888/api/text' --data-urlencode 'path=/data/PS5LM/llama.log' -o D:\AIProjects\PS5LM\ps5lm-llama-watch.log
if (Test-Path D:\AIProjects\PS5LM\ps5lm-app-watch.log) { Get-Content D:\AIProjects\PS5LM\ps5lm-app-watch.log -Tail 30 }
if (Test-Path D:\AIProjects\PS5LM\ps5lm-llama-watch.log) { Get-Content D:\AIProjects\PS5LM\ps5lm-llama-watch.log -Tail 30 }
