# Samples /slots every N seconds; logs task, prefill progress, cache, decode progress.
$ErrorActionPreference = 'Continue'
$out = 'D:\AIProjects\PS5LM\workload-monitor.csv'
"utc,task,processing,prompt_total,prompt_processed,prompt_cache,decoded,remain" | Set-Content $out
$deadline = (Get-Date).AddMinutes(40)
while ((Get-Date) -lt $deadline) {
    $raw = & curl.exe --noproxy '*' -s -m 8 'http://192.168.1.44:8081/slots'
    if ($raw) {
        try {
            $s = ($raw | ConvertFrom-Json)[0]
            $nt = $s.next_token[0]
            $line = '{0:HH:mm:ss},{1},{2},{3},{4},{5},{6},{7}' -f `
                (Get-Date).ToUniversalTime(), $s.id_task, $s.is_processing,
                $s.n_prompt_tokens, $s.n_prompt_tokens_processed, $s.n_prompt_tokens_cache,
                $nt.n_decoded, $nt.n_remain
            Add-Content $out $line
            Write-Output $line
        } catch { Write-Output "parse-error: $_" }
    }
    Start-Sleep -Seconds 15
}
