$ErrorActionPreference = 'Stop'
$env:GCM_INTERACTIVE = 'never'
$env:GCM_CAN_PROMPT = 'false'
$env:GIT_TERMINAL_PROMPT = '0'

# 1. Retrieve stored credential silently (never printed in full)
$out = "protocol=https`nhost=github.com`n`n" | git credential fill 2>$null
$userLine = $out | Select-String '^username='
$passLine = $out | Select-String '^password='
if (-not $passLine) { Write-Output 'NO STORED CREDENTIAL FOR github.com'; exit 1 }
$user = if ($userLine) { $userLine.Line.Substring(9) } else { 'x-access-token' }
$tok = $passLine.Line.Substring(9)
Write-Output ("stored cred: user={0} token={1}*** (len {2})" -f $user, $tok.Substring(0, [Math]::Min(6, $tok.Length)), $tok.Length)

$h = @{ Authorization = "Bearer $tok"; Accept = 'application/vnd.github+json'; 'User-Agent' = 'ps5lm-tuning-campaign' }

# 2. Identity + scopes
try {
  $r = Invoke-WebRequest -Uri 'https://api.github.com/user' -Headers $h -UseBasicParsing
  $me = $r.Content | ConvertFrom-Json
  Write-Output ("api identity: {0} (id {1}); scopes: {2}" -f $me.login, $me.id, $r.Headers['X-OAuth-Scopes'])
  $owner = $me.login
} catch {
  Write-Output ("api /user FAILED: {0} {1}" -f $_.Exception.Message, $_.ErrorDetails.Message)
  exit 1
}

# 3. Fork cobanov/PS5LM under the authenticated account (idempotent)
$forkName = "$owner/PS5LM"
try {
  $null = Invoke-WebRequest -Uri "https://api.github.com/repos/$forkName" -Headers $h -UseBasicParsing
  Write-Output "fork already exists: $forkName"
} catch {
  try {
    $f = Invoke-RestMethod -Uri 'https://api.github.com/repos/cobanov/PS5LM/forks' -Headers $h -Method POST -Body '{}' -ContentType 'application/json'
    Write-Output "fork created: $($f.full_name)"
  } catch {
    Write-Output ("fork creation FAILED: {0} {1}" -f $_.Exception.Message, $_.ErrorDetails.Message)
    exit 1
  }
}

# 4. Push main from the WSL clone; token enters bash via stdin, masked in output
$bashScript = @'
read -r T
cd ~/PS5LM || exit 1
echo "local HEAD: $(git rev-parse HEAD)"
ok=0; out=''
for i in 1 2 3 4 5; do
  if out=$(git push "https://x-access-token:${T}@github.com/{OWNER}/PS5LM.git" main 2>&1); then ok=1; break; fi
  echo "push attempt $i failed; retry in 6s"
  sleep 6
done
echo "${out//$T/***}"
[ $ok -eq 1 ] && echo PUSH_OK || echo PUSH_FAIL
git remote get-url fork >/dev/null 2>&1 || git remote add fork "https://github.com/{OWNER}/PS5LM.git"
git remote -v | head -4
exit $((1-ok))
'@
$bashScript = $bashScript.Replace('{OWNER}', $owner)
$tok | wsl -d Ubuntu -u skylar bash -lc $bashScript

# 5. Verify the commit is online
Start-Sleep -Seconds 3
try {
  $c = Invoke-RestMethod -Uri "https://api.github.com/repos/$forkName/commits?per_page=1" -Headers $h
  $msg = ($c[0].commit.message -split "`n")[0]
  Write-Output ("online main: {0}  {1}" -f $c[0].sha.Substring(0, 7), $msg)
} catch {
  Write-Output ("verify FAILED: {0}" -f $_.Exception.Message)
}
