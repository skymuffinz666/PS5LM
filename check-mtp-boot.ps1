$ErrorActionPreference = 'Continue'
$base = 'http://192.168.1.44:8888'
$log = & curl.exe --noproxy '*' --silent -G "$base/api/text" --data-urlencode 'path=/data/PS5LM/app.log' 2>$null
$lines = $log -split "`n"
Write-Output "log lines: $($lines.Count)"
Write-Output '--- llama.cpp-ish lines ---'
$lines | Select-String -Pattern 'load|tensor|vulkan|ggml|buffer|alloc|model|quant|iq2|kv|self|n_ctx|spec|mtp|draft' | Select-Object -Last 15
Write-Output '--- api alive? ---'
& curl.exe --noproxy '*' -s -o NUL -w '%{http_code}' --max-time 5 "$base/api/list?path=/data/PS5LM"
Write-Output ''
Write-Output '--- health ---'
& curl.exe --noproxy '*' -s -o NUL -w '%{http_code}' --max-time 5 'http://192.168.1.44:8081/health'
