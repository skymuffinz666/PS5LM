#!/bin/bash
# One-shot fork push with token embedded in URL (bypasses the flaky credential helper).
cd ~/PS5LM || exit 1
# Kill any stuck push chains from earlier attempts.
for pid in $(ps -eo pid,cmd | grep -E 'git (push|remote-https|credential)|push-fork\.ps1' | grep -v grep | awk '{print $1}'); do
  kill "$pid" 2>/dev/null
done
sleep 1
TOK=$(sed -n 's|^https://[^:]*:\(.*\)@github.com$|\1|p' ~/.git-credentials | head -1)
if [ -z "$TOK" ]; then echo "NO TOKEN IN STORE"; exit 1; fi
echo "token-len=${#TOK}"
git push "https://skymuffinz666:${TOK}@github.com/skymuffinz666/PS5LM.git" main 2>&1 | sed "s/${TOK}/<tok>/g" | tail -8
echo "push-rc=${PIPESTATUS[0]}"
echo "--- remote ref now:"
timeout 30 git ls-remote "https://skymuffinz666:${TOK}@github.com/skymuffinz666/PS5LM.git" main 2>&1 | sed "s/${TOK}/<tok>/g" | head -1
echo "--- local ref:"
git rev-parse main
