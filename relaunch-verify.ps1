$ErrorActionPreference = 'Stop'
$base = 'http://192.168.1.44:8888'

Write-Output '=== eboot size check (old=108792506, new=108903600) ==='
$listing = & curl.exe --noproxy '*' --silent -G "$base/api/list" --data-urlencode 'path=/data/homebrew/PPSA99575'
$e = ($listing | ConvertFrom-Json).entries | Where-Object { $_.name -eq 'eboot.bin' }
Write-Output ("eboot.bin on console: {0} bytes" -f $e.size)
if ($e.size -ne 108792506) { throw 'eboot is NOT the v0.11.1 artifact - abort launch' }

Write-Output '=== quit file check ==='
$l2 = & curl.exe --noproxy '*' --silent -G "$base/api/list" --data-urlencode 'path=/data/PS5LM'
$q = ($l2 | ConvertFrom-Json).entries | Where-Object { $_.name -eq 'quit' }
if ($q) { Write-Output 'WARNING: quit file still present - launching would self-kill again'; } else { Write-Output 'quit file absent - safe to launch' }

Write-Output '=== launch ==='
$launchRaw = & curl.exe --noproxy '*' --silent -X POST "$base/api/launch-elf" -H 'Content-Type: application/x-www-form-urlencoded' --data 'path=%2Fdata%2FPS5LM%2Flaunch-PPSA99575.elf'
Write-Output "launch-elf response: $launchRaw"

Write-Output '=== wait for health (8 min) ==='
$up = $false
$deadline = (Get-Date).AddMinutes(8)
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 10
    $code = & curl.exe --noproxy '*' -s -o NUL -w '%{http_code}' --max-time 5 'http://192.168.1.44:8081/health'
    if ($code -eq '200') { $up = $true; break }
}
if (-not $up) {
    Write-Output 'STILL DOWN - app.log tail:'
    $logTail = & curl.exe --noproxy '*' --silent -G "$base/api/text" --data-urlencode 'path=/data/PS5LM/app.log'
    Write-Output ($logTail -split "`n" | Select-Object -Last 20)
    exit 2
}
Start-Sleep -Seconds 3
$log = & curl.exe --noproxy '*' --silent -G "$base/api/text" --data-urlencode 'path=/data/PS5LM/app.log'
if ($log -match 'app-args\.txt overrides the planner') { Write-Output 'app.log: override line confirmed' } else { Write-Output 'WARN: no override line' }
if ($log -match 'quit requested') { Write-Output 'WARN: quit requested seen in current app.log' } else { Write-Output 'no quit line - good' }

Write-Output '=== smoke chat ==='
Set-Content -Path D:\AIProjects\PS5LM\smoke-payload.json -Value '{"messages":[{"role":"user","content":"Reply with exactly: ready"}],"max_tokens":64,"temperature":0}' -Encoding ASCII -NoNewline
$smoke = & curl.exe --noproxy '*' --silent --max-time 180 'http://192.168.1.44:8081/v1/chat/completions' -H 'Content-Type: application/json' --data-binary '@D:\AIProjects\PS5LM\smoke-payload.json'
Write-Output "smoke: $smoke"
if ($smoke -match '"object":"chat.completion"') { Write-Output 'ROLLBACK VERIFIED: v0.11.1 healthy, combo args, inference OK' } else { Write-Output 'WARN: unexpected smoke response'; exit 3 }
