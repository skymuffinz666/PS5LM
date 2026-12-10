for ($i = 0; $i -lt 8; $i++) {
    $c = & curl.exe --noproxy '*' -s -o NUL -w '%{http_code}' --max-time 5 'http://192.168.1.44:8081/health'
    Write-Output ('probe ' + $i + ': HTTP ' + $c + ' at ' + (Get-Date -Format 'HH:mm:ss'))
    Start-Sleep -Seconds 10
}
& curl.exe --noproxy '*' -s -G 'http://192.168.1.44:8888/api/text' --data-urlencode 'path=/data/PS5LM/llama.log' -o D:\AIProjects\PS5LM\llama-probe.log
Write-Output '--- llama.log tail ---'
Get-Content D:\AIProjects\PS5LM\llama-probe.log -Tail 8
