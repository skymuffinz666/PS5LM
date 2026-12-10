$ErrorActionPreference = 'Stop'
$env:GCM_INTERACTIVE = 'never'
$env:GIT_TERMINAL_PROMPT = '0'

$out = "protocol=https`nhost=github.com`n`n" | git credential fill 2>$null
$passLine = $out | Select-String '^password='
if (-not $passLine) { Write-Output 'NO STORED CREDENTIAL'; exit 1 }
$tok = $passLine.Line.Substring(9)
$tokFile = Join-Path $env:TEMP 'ps5lm-ghtok.txt'

# payload: title + preamble + findings doc, valid JSON, UTF-8 no BOM
$doc = Get-Content 'D:\AIProjects\PS5LM\findings-ps5lm-qwen4.md' -Raw
$preamble = "Field report from a tuning campaign on a jailbroken PS5 Slim running PS5LM v0.11.1 with Qwen4-35B-A3B UD-IQ2_XXS (128k context, vision, agent workload at 78-85k context). The full document is committed at https://github.com/skymuffinz666/PS5LM/blob/main/docs/QWEN4-TUNING-FINDINGS.md - the content follows.`n`nThe part I would most value input on is section 6 (the APR logging anomaly and the three questions at its end). Section 1 is a drop-in config win other users might want to try.`n`n---`n`n"
$payload = @{
  title = 'Qwen4-35B-A3B UD-IQ2_XXS on PS5 Slim (FW 13.00): ngram-mod tuning results, KV-quant trade-off, and an APR logging anomaly'
  body  = $preamble + $doc
} | ConvertTo-Json -Depth 3
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText('D:\AIProjects\PS5LM\issue-payload.json', $payload, $utf8NoBom)
Write-Output ("payload bytes: {0}" -f (Get-Item 'D:\AIProjects\PS5LM\issue-payload.json').Length)

try {
  [System.IO.File]::WriteAllText($tokFile, $tok)
  wsl -d Ubuntu -u skylar bash /mnt/d/AIProjects/PS5LM/push-issue.sh
  Write-Output ("wsl exit: {0}" -f $LASTEXITCODE)
} finally {
  Remove-Item $tokFile -ErrorAction SilentlyContinue
  Remove-Item 'D:\AIProjects\PS5LM\issue-payload.json' -ErrorAction SilentlyContinue
  Write-Output ("cleanup - token file removed: {0}, payload removed: {1}" -f (-not (Test-Path $tokFile)), (-not (Test-Path 'D:\AIProjects\PS5LM\issue-payload.json')))
}
