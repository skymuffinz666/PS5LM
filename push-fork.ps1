$ErrorActionPreference = 'Stop'
# Pull the saved github.com credential from the Windows credential manager...
$cred = "protocol=https`nhost=github.com`n" | git credential fill
$user = ($cred | Select-String '^username=').Line.Split('=', 2)[1]
$pass = ($cred | Select-String '^password=').Line.Split('=', 2)[1]
if (-not $user -or -not $pass) { throw 'no credential found' }
"credential: user=$user token-len=$($pass.Length)"
# ...and install it into the WSL git credential store (store helper, 0600).
$line = "https://$user`:$pass@github.com"
$line | wsl -e bash -c "umask 077; touch ~/.git-credentials; sed -i '/@github\.com/d' ~/.git-credentials; cat >> ~/.git-credentials"
wsl -e bash -c "git config --global credential.helper store; ls -la ~/.git-credentials"
# Push the #162 reconcile commit to the fork.
wsl -e bash -c "git -C ~/PS5LM push fork main 2>&1 | tail -6; exit `${PIPESTATUS[0]}"
"push-rc=$LASTEXITCODE"
wsl -e bash -c "timeout 30 git -C ~/PS5LM ls-remote fork main | head -1; git -C ~/PS5LM rev-parse main"
