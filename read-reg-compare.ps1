$labels = @('k1','k1b','iso-ctl','k1rev','k1rev2','k4')
foreach ($l in $labels) {
    $p = 'D:\AIProjects\PS5LM\bench\battery-159-' + $l + '.json'
    if (-not (Test-Path $p)) { Write-Output ("=== $l : NO FILE ==="); continue }
    $j = Get-Content $p | ConvertFrom-Json
    $r = $j.reg
    if ($null -eq $r) { Write-Output ("=== $l : no reg phase ==="); continue }
    Write-Output ("=== $l : c391=" + $r.c391 + " tools=" + $r.tools + " vision=" + $r.vision + " status=" + $r.status + " ===")
    if ($j.prefill) { Write-Output ("    prefill=" + $j.prefill.prefill_tok_s + " n=" + $j.prefill.prefill_n + " smalldec=" + $j.prefill.small_decode_tok_s) }
}
