$ErrorActionPreference = 'Stop'
$env:GCM_INTERACTIVE = 'never'
$env:GIT_TERMINAL_PROMPT = '0'

$out = "protocol=https`nhost=github.com`n`n" | git credential fill 2>$null
$passLine = $out | Select-String '^password='
if (-not $passLine) { Write-Output 'NO STORED CREDENTIAL'; exit 1 }
$tok = $passLine.Line.Substring(9)
$tokFile = Join-Path $env:TEMP 'ps5lm-ghtok.txt'
$h = @{ Authorization = "Bearer $tok"; Accept = 'application/vnd.github+json'; 'User-Agent' = 'ps5lm-tuning-campaign' }

try {
  # --- 1. push main to fork (fast-forward: c6fee45 -> 9b1a36d) ---
  [System.IO.File]::WriteAllText($tokFile, $tok)
  wsl -d Ubuntu -u skylar bash -lc 'T=$(cat /mnt/c/Users/skyla/AppData/Local/Temp/ps5lm-ghtok.txt); cd ~/PS5LM && out=$(git push "https://x-access-token:${T}@github.com/skymuffinz666/PS5LM.git" main 2>&1) && echo "${out//$T/***}" && echo PUSH_OK || { echo "${out//$T/***}"; echo PUSH_FAIL; }'
  Write-Output ("push exit: {0}" -f $LASTEXITCODE)

  # --- 2. check upstream issues are enabled ---
  $repo = Invoke-RestMethod -Uri 'https://api.github.com/repos/cobanov/PS5LM' -Headers $h
  Write-Output ("upstream: has_issues={0} open_issues_count={1}" -f $repo.has_issues, $repo.open_issues_count)
  if (-not $repo.has_issues) { Write-Output 'ISSUES DISABLED - not publishing'; exit 0 }

  # --- 3. publish the findings as an upstream issue ---
  $doc = Get-Content 'D:\AIProjects\PS5LM\findings-ps5lm-qwen4.md' -Raw
  $preamble = @"
Field report from a tuning campaign on a jailbroken PS5 Slim running PS5LM v0.11.1 with Qwen4-35B-A3B UD-IQ2_XXS (128k context, vision, agent workload at 78-85k context). The full document is committed at https://github.com/skymuffinz666/PS5LM/blob/main/docs/QWEN4-TUNING-FINDINGS.md - the content follows.

The part I would most value input on is section 6 (the APR logging anomaly and the three questions at its end). Section 1 is a drop-in config win other users might want to try.

---

"@
  $body = $preamble + $doc
  $payload = @{ title = 'Qwen4-35B-A3B UD-IQ2_XXS on PS5 Slim (FW 13.00): ngram-mod tuning results, KV-quant trade-off, and an APR logging anomaly'; body = $body } | ConvertTo-Json -Depth 3
  $iss = Invoke-RestMethod -Uri 'https://api.github.com/repos/cobanov/PS5LM/issues' -Method POST -Headers $h -ContentType 'application/json' -Body $payload
  Write-Output ("issue created: #{0}  {1}" -f $iss.number, $iss.html_url)
} finally {
  Remove-Item $tokFile -ErrorAction SilentlyContinue
  Write-Output ("temp token file removed: {0}" -f (-not (Test-Path $tokFile)))
}
