#!/usr/bin/env bash
# Run: bash .claude/hooks/protect-secrets.test.sh
set -uo pipefail
hook=$(dirname "$0")/protect-secrets.sh
failed=0
check() { # expected exit code, tool, input field, value
  jq -n --arg t "$2" --arg k "$3" --arg v "$4" '{tool_name: $t, tool_input: {($k): $v}}' | bash "$hook" 2>/dev/null
  local got=$?
  [ "$got" -eq "$1" ] || { echo "FAIL: wanted $1, got $got: $2 $4"; failed=1; }
}

for f in .env /repo/.env.dev /repo/.env.example .secrets/keys/private.pem config-repo/secrets/a.yml /h/.aws/credentials; do
  check 2 Read file_path "$f"; check 2 Write file_path "$f"; check 2 Edit file_path "$f"
done
check 2 Grep path .env
check 2 Grep glob '.env*'
check 0 Grep pattern .env
check 0 Read file_path frontend/ecommerce-app/src/env.d.ts
check 0 Edit file_path services/auth-service/src/main/java/Credentials.java

for c in 'cat .env' 'cat ./.env.dev' 'cat ".env"' 'cat .ENV' 'source .env && ls' 'docker compose --env-file=.env up' 'cat < .env' \
  'rm -rf target' 'rm -fr x' 'rm -r -f x' 'rm -Rf x' 'rm x -rf' 'rm --recursive --force x' 'sudo /bin/rm -rf /' 'ls; rm -rf x' \
  'bash -c "rm -rf x"' '\rm -rf x' 'echo $(rm -rf x)' $'rm \\\n -rf x' 'find . | xargs rm -rf' \
  'git push --force' 'git push -f origin x' 'git push -uf origin x' 'git push --force-with-lease' 'git push origin +main' \
  'git -C /repo push origin x --force'; do
  check 2 Bash command "$c"
done
for c in 'ls -la' 'rm file.txt' 'rm -r dir' 'rm -f a.txt' 'rm -f a; ls -r' 'docker run --rm -f x -r y' 'npm run test' \
  'node -e "process.env.HOME"' 'git push -u origin feat/x' 'git push --follow-tags' 'git push origin feat/x && tail -f log' \
  './mvnw -B -ntp clean verify' 'git worktree remove x'; do
  check 0 Bash command "$c"
done

echo 'not json' | bash "$hook" 2>/dev/null
[ $? -eq 2 ] || { echo 'FAIL: bad input must block'; failed=1; }
[ "$failed" -eq 0 ] && echo 'protect-secrets: all checks passed'
exit "$failed"
