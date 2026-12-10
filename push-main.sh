#!/bin/bash
TOKFILE=/mnt/c/Users/skyla/AppData/Local/Temp/ps5lm-ghtok.txt
T=$(cat "$TOKFILE") || exit 1
cd ~/PS5LM || { echo 'CD FAIL'; exit 1; }
echo "local HEAD: $(git rev-parse HEAD)"
echo "fork main before: $(git ls-remote https://github.com/skymuffinz666/PS5LM.git refs/heads/main 2>&1 | head -1)"
ok=0
out=''
for i in 1 2 3 4 5; do
  if out=$(git push "https://x-access-token:${T}@github.com/skymuffinz666/PS5LM.git" main 2>&1); then ok=1; break; fi
  echo "push attempt $i failed, retrying"
  sleep 6
done
echo "${out//$T/***}"
if [ "$ok" = 1 ]; then echo PUSH_OK; else echo PUSH_FAIL; fi
git remote get-url fork >/dev/null 2>&1 || git remote add fork https://github.com/skymuffinz666/PS5LM.git
echo "fork main after: $(git ls-remote https://github.com/skymuffinz666/PS5LM.git refs/heads/main 2>&1 | head -1)"
exit $((1 - ok))
