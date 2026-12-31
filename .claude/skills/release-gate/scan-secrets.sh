#!/usr/bin/env bash
# Fails if the branch adds a secret-bearing file or a line that looks like a live credential.
# shortcut: known key formats only, add gitleaks to CI when generic high-entropy secrets matter
set -euo pipefail
base=$(git merge-base "${1:-origin/main}" HEAD)
status=0

files=$(git diff --name-only --diff-filter=AMR "$base" HEAD |
  grep -E '(^|/)(\.env(\..+)?|\.secrets/.*|[^/]+\.(pem|p12|jks|key))$' |
  grep -vE '(^|/)\.env\.example$|/test/' || true)
if [ -n "$files" ]; then
  printf 'Secret-bearing files added:\n%s\n' "$files"
  status=1
fi

# Prints only file names, so the scan itself never puts a secret in the log.
pattern='^\+.*(AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{50}|rzp_live_[A-Za-z0-9]{10}|sk-ant-[A-Za-z0-9-]{20}|xox[baprs]-[A-Za-z0-9-]{10}|[0-9a-f]{36}NRAL)'
while IFS= read -r -d '' file; do
  if git diff "$base" HEAD -- ":(literal)$file" | grep -qE -e "$pattern"; then
    printf 'Credential pattern added in: %s\n' "$file"
    status=1
  fi
done < <(git diff -z --name-only --diff-filter=AMR "$base" HEAD)

[ "$status" -eq 0 ] && echo "No secrets found."
exit "$status"
