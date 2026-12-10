$ErrorActionPreference = 'Continue'
function Probe { return (& curl.exe --noproxy '*' -s -o NUL -w '%{http_code}' --max-time 5 'http://192.168.1.44:8081/health') }

# Phase 1: wait for the OLD server to go down (restart in progress)
$downDeadline = (Get-Date).AddMinutes(15)
$sawDown = $false
while ((Get-Date) -lt $downDeadline) {
    $code = Probe
    if ($code -ne '200') { $sawDown = $true; Write-Output "old server down (probe: $code); waiting for new server..."; break }
    Start-Sleep -Seconds 5
}
if (-not $sawDown) { Write-Output 'TIMEOUT: old server never went down in 15 min - app not restarted yet?'; exit 1 }

# Phase 2: wait for the NEW server to come up
$upDeadline = (Get-Date).AddMinutes(30)
while ((Get-Date) -lt $upDeadline) {
    Start-Sleep -Seconds 10
    $code = Probe
    if ($code -eq '200') { Write-Output 'SERVER READY: fresh process with MTP args'; exit 0 }
}
Write-Output 'TIMEOUT: new server not ready in 30 min; dumping log tails'
& curl.exe --noproxy '*' -s -G 'http://192.168.1.44:8888/api/text' --data-urlencode 'path=/data/PS5LM/app.log' -o D:\AIProjects\PS5LM\ps5lm-app-watch.log
& curl.exe --noproxy '*' -s -G 'http://192.168.1.44:8888/api/text' --data-urlencode 'path=/data/PS5LM/llama.log' -o D:\AIProjects\PS5LM\ps5lm-llama-watch.log
if (Test-Path D:\AIProjects\PS5LM\ps5lm-app-watch.log) { Get-Content D:\AIProjects\PS5LM\ps5lm-app-watch.log -Tail 25 }
if (Test-Path D:\AIProjects\PS5LM\ps5lm-llama-watch.log) { Get-Content D:\AIProjects\PS5LM\ps5lm-llama-watch.log -Tail 25 }
