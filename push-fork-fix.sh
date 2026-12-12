#!/bin/bash
cd ~/PS5LM || exit 1
echo "=== raw line (cat -A): ==="
cat -A ~/.git-credentials
echo "=== fix: strip CR, rewrite ==="
TOK=$(tr -d '\r' < ~/.git-credentials | sed -n 's|^https://[^:]*:\(.*\)@github.com$|\1|p' | head -1)
echo "token-len=${#TOK} prefix=${TOK:0:4}"
if [ -z "$TOK" ]; then echo "STILL NO TOKEN"; exit 1; fi
printf 'https://skymuffinz666:%s@github.com\n' "$TOK" > ~/.git-credentials
chmod 600 ~/.git-credentials
echo "=== verify store resolves now: ==="
printf 'protocol=https\nhost=github.com\n\n' | GIT_TERMINAL_PROMPT=0 git credential fill 2>&1 | sed 's/password=.*/password=<set>/'
echo "=== push: ==="
git push "https://skymuffinz666:${TOK}@github.com/skymuffinz666/PS5LM.git" main 2>&1 | sed "s/${TOK}/<tok>/g" | tail -8
echo "push-rc=${PIPESTATUS[0]}"
echo "=== remote ref: ==="
timeout 30 git ls-remote "https://skymuffinz666:${TOK}@github.com/skymuffinz666/PS5LM.git" main 2>&1 | sed "s/${TOK}/<tok>/g" | head -1
git rev-parse main
