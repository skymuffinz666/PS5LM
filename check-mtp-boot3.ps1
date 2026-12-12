$ErrorActionPreference = 'Continue'
$base = 'http://192.168.1.44:8888'
$log = & curl.exe --noproxy '*' --silent -G "$base/api/text" --data-urlencode 'path=/data/PS5LM/app.log' 2>$null
$lines = $log -split "`n"
Write-Output "log lines: $($lines.Count)"
Write-Output '--- last 12 ps5lm-app / llama lines ---'
$lines | Select-String -Pattern 'ps5lm-app|llama|draft|spec|mtp|arg|error|returned' | Select-Object -Last 12
Write-Output '--- health ---'
& curl.exe --noproxy '*' -s -o NUL -w '%{http_code}' --max-time 5 'http://192.168.1.44:8081/health'
