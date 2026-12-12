$ErrorActionPreference = 'Continue'
$base = 'http://192.168.1.44:8888'
$log = & curl.exe --noproxy '*' --silent -G "$base/api/text" --data-urlencode 'path=/data/PS5LM/app.log' 2>$null
$lines = $log -split "`n"
Write-Output "log lines: $($lines.Count)"
Write-Output '--- raw last 20 lines ---'
$lines | Select-Object -Last 20
Write-Output '--- any line after 19:50:33 that is not a ps5- perf line? ---'
$lines | Select-String -Pattern 'ps5lm-app|llama|server|listen|8081|http' | Select-Object -Last 10
