$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'gh-token.ps1')   # shared bootstrap: sets $tok, $tokFile, $user; exits 1 if no stored credential

try {
  [System.IO.File]::WriteAllText($tokFile, $tok)
  wsl -d Ubuntu -u skylar bash /mnt/d/AIProjects/PS5LM/push-main2.sh
  Write-Output ("wsl exit: {0}" -f $LASTEXITCODE)

  $h = @{ Authorization = "Bearer $tok"; Accept = 'application/vnd.github+json'; 'User-Agent' = 'ps5lm-tuning-campaign' }
  Start-Sleep -Seconds 2
  $c = Invoke-RestMethod -Uri 'https://api.github.com/repos/skymuffinz666/PS5LM/commits?per_page=2' -Headers $h
  foreach ($x in $c) { Write-Output ("online: {0}  {1}  ({2})" -f $x.sha.Substring(0, 7), $x.commit.message.Split("`n")[0], $x.commit.committer.date) }
} finally {
  Remove-Item $tokFile -ErrorAction SilentlyContinue
  Write-Output ("temp token file removed: {0}" -f (-not (Test-Path $tokFile)))
}
