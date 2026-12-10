$ErrorActionPreference = 'Continue'
$deadline = (Get-Date).AddMinutes(30)
$ready = $false
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 10
    $props = & curl.exe --noproxy '*' -s --max-time 5 'http://192.168.1.44:8081/props'
    if ($props) {
        try {
            $p = $props | ConvertFrom-Json
            $nctx = $p.default_generation_settings.n_ctx
            if ($nctx -eq 131072) { $ready = $true; break }
            Write-Output "server responding but n_ctx=$nctx (expected 131072)"
        } catch { }
    }
}
if ($ready) {
    Write-Output 'SERVER READY: n_ctx=131072 confirmed'
    exit 0
}
Write-Output 'TIMEOUT: server did not come up with 128k context in 30 minutes; dumping log tails'
& curl.exe --noproxy '*' -s -G 'http://192.168.1.44:8888/api/text' --data-urlencode 'path=/data/PS5LM/app.log' -o D:\AIProjects\PS5LM\ps5lm-app-watch.log
& curl.exe --noproxy '*' -s -G 'http://192.168.1.44:8888/api/text' --data-urlencode 'path=/data/PS5LM/llama.log' -o D:\AIProjects\PS5LM\ps5lm-llama-watch.log
if (Test-Path D:\AIProjects\PS5LM\ps5lm-app-watch.log) { Get-Content D:\AIProjects\PS5LM\ps5lm-app-watch.log -Tail 30 }
if (Test-Path D:\AIProjects\PS5LM\ps5lm-llama-watch.log) { Get-Content D:\AIProjects\PS5LM\ps5lm-llama-watch.log -Tail 30 }
