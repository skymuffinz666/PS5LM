$ErrorActionPreference = 'Stop'
$env:GCM_INTERACTIVE = 'never'
$env:GIT_TERMINAL_PROMPT = '0'

$out = "protocol=https`nhost=github.com`n`n" | git credential fill 2>$null
$passLine = $out | Select-String '^password='
if (-not $passLine) { Write-Output 'NO STORED CREDENTIAL'; exit 1 }
$tok = $passLine.Line.Substring(9)
$tokFile = Join-Path $env:TEMP 'ps5lm-ghtok.txt'

try {
  # token to temp file (never echoed), bash reads it inside WSL
  [System.IO.File]::WriteAllText($tokFile, $tok)
  wsl -d Ubuntu -u skylar bash /mnt/d/AIProjects/PS5LM/push-main.sh
  Write-Output ("wsl exit: {0}" -f $LASTEXITCODE)

  # verify online state via API
  $h = @{ Authorization = "Bearer $tok"; Accept = 'application/vnd.github+json'; 'User-Agent' = 'ps5lm-tuning-campaign' }
  Start-Sleep -Seconds 2
  $repo = Invoke-RestMethod -Uri 'https://api.github.com/repos/skymuffinz666/PS5LM' -Headers $h
  Write-Output ("fork: {0} default={1} pushed_at={2}" -f $repo.full_name, $repo.default_branch, $repo.pushed_at)
  $c = Invoke-RestMethod -Uri 'https://api.github.com/repos/skymuffinz666/PS5LM/commits?per_page=1' -Headers $h
  $msg = ($c[0].commit.message -split "`n")[0]
  Write-Output ("online main: {0}  {1}" -f $c[0].sha.Substring(0, 7), $msg)
} finally {
  Remove-Item $tokFile -ErrorAction SilentlyContinue
  Write-Output ("temp token file removed: {0}" -f (-not (Test-Path $tokFile)))
}
