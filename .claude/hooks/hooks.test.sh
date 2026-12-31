#!/usr/bin/env bash
# Self-check for protect-secrets.sh. Run: bash .claude/hooks/hooks.test.sh
hook="$(dirname "$0")/protect-secrets.sh"
fail=0
check() { # expected-exit tool value
  local key=file_path got
  [ "$2" = Bash ] && key=command
  jq -n --arg t "$2" --arg k "$key" --arg v "$3" '{tool_name:$t,tool_input:{($k):$v}}' | bash "$hook" 2>/dev/null
  got=$?
  [ "$got" -eq "$1" ] || { echo "FAIL: expected $1, got $got: $2 $3"; fail=1; }
}
for f in .env /repo/.env /repo/.env.local /repo/frontend/.env.production /repo/.secrets/keys/private.pem; do
  check 2 Edit "$f"; check 2 Write "$f"
done
for f in /repo/.env.example /repo/src/environment.ts /repo/.envrc.md /repo/README.md; do check 0 Edit "$f"; done
while IFS= read -r c; do check 2 Bash "$c"; done <<'EOF'
echo A=1 > .env
echo A=1 >>.env
echo A=1 > "/repo/.env"
echo A=1 | tee -a .env
sed -i 's/a/b/' .env
sed -i.bak s/a/b/ ./.env.local
cp .env.example .env
rm -f /repo/.env
cd /repo && mv x .env
git add -f .env
rm -rf .secrets
cp k.pem .secrets/keys/private.pem
EOF
check 2 Bash $'ls\nrm .env'
while IFS= read -r c; do check 0 Bash "$c"; done <<'EOF'
docker compose --env-file .env up -d
docker compose --env-file .env ps > out.txt
cp .env.example /tmp/x
git add .env.example
grep -rn process.env src > out.txt
rm -rf target; ls .env
./mvnw -B test
EOF
echo '{bad' | bash "$hook" 2>/dev/null; [ $? -eq 2 ] || { echo "FAIL: malformed input must be denied"; fail=1; }
[ "$fail" -eq 0 ] && echo "hook checks passed"
exit "$fail"
