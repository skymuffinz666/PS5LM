$files = @('bench-depth-screen-k1.json','bench-depth-screen-k1r.json','bench-depth-screen-k1b.json','bench-depth-screen-k1b-warm.json','bench-depth-screen-k1rev.json','bench-depth-screen-k1rev-warm.json','bench-depth-screen-k1rev2.json','bench-depth-screen-k1rev2-warm.json')
foreach ($f in $files) {
    $p = 'D:\AIProjects\PS5LM\bench\' + $f
    if (-not (Test-Path $p)) { Write-Output ("=== $f MISSING ==="); continue }
    $j = Get-Content $p | ConvertFrom-Json
    Write-Output ("=== $f : label=" + $j.label + " avg=" + $j.avg + " ===")
    foreach ($s in $j.samples) {
        Write-Output ("  " + $s.sample + ": decode=" + $s.decode_tok_s + " prefill=" + $s.prefill_tok_s + " cached=" + $s.cached_n + " prompt_n=" + $s.prompt_n)
    }
}
