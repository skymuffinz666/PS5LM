param(
    [string]$Base = 'c98k',
    [Parameter(Mandatory = $true)][string]$Cand,
    [Parameter(Mandatory = $true)][double]$FreeGiB
)
# Adoption gate (same methodology as the ngram adoption):
#   speed:    cand cold >= base cold - 1.0  AND  cand hot >= base hot - 1.0
#   headroom: pool free @ready >= 0.75 GiB (planner threshold; below = reject regardless of speed)
$ErrorActionPreference = 'Stop'
$DIR = 'D:\AIProjects\PS5LM'
$baseJ = Get-Content "$DIR\bench-depth-proper-$Base.json" -Raw | ConvertFrom-Json
$candJ = Get-Content "$DIR\bench-depth-proper-$Cand.json" -Raw | ConvertFrom-Json

function Sample($j, $name) { ($j.samples | Where-Object { $_.sample -eq $name }).decode_tok_s }

$bc = Sample $baseJ 'cold'; $bh = Sample $baseJ 'hot'
$cc = Sample $candJ 'cold'; $ch = Sample $candJ 'hot'
$gateC = [Math]::Round($bc - 1.0, 1); $gateH = [Math]::Round($bh - 1.0, 1)

$speedPass = ($cc -ge $gateC) -and ($ch -ge $gateH)
$headPass = ($FreeGiB -ge 0.75)

Write-Output ("base   ($Base): cold $bc  hot $bh")
Write-Output ("cand   ($Cand): cold $cc  hot $ch   (deltas: cold {0:+0.0;-0.0}  hot {1:+0.0;-0.0})" -f ($cc - $bc), ($ch - $bh))
Write-Output ("speed gate:    cold >= $gateC : $(if ($cc -ge $gateC) {'PASS'} else {'FAIL'})   hot >= $gateH : $(if ($ch -ge $gateH) {'PASS'} else {'FAIL'})")
Write-Output ("headroom gate: free@ready $FreeGiB GiB >= 0.75 : $(if ($headPass) {'PASS'} else {'FAIL'})")
$verdict = if ($speedPass -and $headPass) { 'ADOPT' } else { 'REJECT' }
Write-Output "VERDICT ($Cand): $verdict"
Add-Content -Path "$DIR\step3-results.txt" -Value ("GATE {0}: cold {1} hot {2} free {3} GiB -> {4}" -f $Cand, $cc, $ch, $FreeGiB, $verdict)
