# Shared GitHub-token bootstrap for the publish/push scripts (dedupes the
# credential-fill boilerplate that was copy-pasted across 9 .ps1 files).
#
# Usage:  . (Join-Path $PSScriptRoot 'gh-token.ps1')
# Sets:   $tok     - the PAT (never echoed by convention)
#         $tokFile - path of the temp token file the WSL/bash side reads
#         $user    - stored username, or 'x-access-token' if none
# Exits 1 if no stored credential for github.com.

$env:GCM_INTERACTIVE = 'never'
$env:GCM_CAN_PROMPT = 'false'
$env:GIT_TERMINAL_PROMPT = '0'

# helper-selector can hang/fail non-interactively; force the manager helper directly
$out = "protocol=https`nhost=github.com`n`n" | git -c credential.helper=manager credential fill 2>$null
$userLine = $out | Select-String '^username='
$passLine = $out | Select-String '^password='
if (-not $passLine) { Write-Output 'NO STORED CREDENTIAL FOR github.com'; exit 1 }
$user = if ($userLine) { $userLine.Line.Substring(9) } else { 'x-access-token' }
$tok = $passLine.Line.Substring(9)
$tokFile = Join-Path $env:TEMP 'ps5lm-ghtok.txt'
