#!/usr/bin/env bash
# Self-check for the secret guard and the release-gate scanner. Run: bash .claude/hooks/hooks.test.sh
here=$(cd "$(dirname "$0")" && pwd)
fail=0
check() { # expected-exit tool value
  local key=file_path got
  [ "$2" = Bash ] && key=command
  jq -n --arg t "$2" --arg k "$key" --arg v "$3" '{tool_name:$t,tool_input:{($k):$v}}' |
    bash "$here/protect-secrets.sh" 2>/dev/null
  got=$?
  [ "$got" -eq "$1" ] || { echo "FAIL: expected $1, got $got: $2 $3"; fail=1; }
}

for f in .env /repo/.env /repo/.ENV /repo/.env.local /repo/web/.env.production /repo/.secrets/keys/private.pem; do
  check 2 Edit "$f"; check 2 Read "$f"
done
for f in .env.example /repo/.env.example /repo/src/environment.ts /repo/.envrc /repo/README.md; do
  check 0 Edit "$f"
done
while IFS= read -r c; do check 2 Bash "$c"; done <<'EOF'
echo A=1 > .env
echo A=1 >| .env
echo A=1 >& "/repo/.env"
cp x .env>log
cp .env.example .env
sed -e s/a/b/ -i .env
sed --in-place s/a/b/ ./.env.local
rm .env*
\rm .env
curl -o .env https://example.test
find . -name .env -delete
git add -f .env
rm -rf .secrets
cat .env
docker compose --env-file .env config > .env
EOF
check 2 Bash $'ls\nrm .env'
while IFS= read -r c; do check 0 Bash "$c"; done <<'EOF'
docker compose --env-file .env up -d
docker compose --env-file=.env ps > out.txt
cp .env.example /tmp/x
git add .env.example
grep -rn process.env.HOME src > out.txt
grep -rn import.meta.env src
make env
./mvnw -B test
EOF
echo '{bad' | bash "$here/protect-secrets.sh" 2>/dev/null
[ $? -eq 2 ] || { echo "FAIL: malformed input must be denied"; fail=1; }

# Scanner: each case is one commit in a throwaway repository. The key is assembled here, not real.
scan="$here/../skills/release-gate/scan-secrets.sh"
key="AKIA$(printf 'A%.0s' {1..16})"
scan_case() { # expected-exit label setup-commands
  local dir got
  dir=$(mktemp -d)
  (
    cd "$dir" && git init -q . && git config user.email t@example.test && git config user.name t
    git config commit.gpgsign false
    git commit -q --allow-empty -m base && git tag base
    eval "$3"
    git add -Af . && git commit -q --allow-empty -m change
    bash "$scan" base >out.log 2>&1
    got=$?
    if grep -q "$key" out.log; then echo "FAIL: scanner printed the key: $2"; got=99; fi
    exit "$got"
  )
  got=$?
  rm -rf "$dir"
  [ "$got" -eq "$1" ] || { echo "FAIL: scanner expected $1, got $got: $2"; fail=1; }
}
scan_case 0 "clean file" 'echo hello >a.txt'
scan_case 1 "key in a path with a space" 'echo "k=$key" >"a b.txt"'
scan_case 1 "key at the top of a large file" '{ echo "$key"; seq 1 300000; } >big.txt'
scan_case 1 "key removed in a later commit" 'echo "$key" >a; git add a; git commit -qm one; echo ok >a'
scan_case 1 "key in a binary file" 'printf "\0\n%s\n" "$key" >a.bin'
scan_case 1 "key in a file marked -diff" 'echo "a.txt -diff" >.gitattributes; echo "$key" >a.txt'
scan_case 1 "key file outside src/test" 'mkdir -p deploy/test; echo x >deploy/test/PROD.PEM'
scan_case 1 "key file with an accented name" 'echo x >clé.pem'
scan_case 0 "test fixture key file" 'mkdir -p s/src/test; echo x >s/src/test/k.pem'

[ "$fail" -eq 0 ] && echo "hook and scanner checks passed"
exit "$fail"
