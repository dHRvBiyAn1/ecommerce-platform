#!/usr/bin/env bash
# Fails if any commit since the base adds a secret-bearing file or a line that looks like a live key.
# shortcut: known key formats only, add gitleaks to CI when passwords and other generic secrets matter
set -euo pipefail
base=$(git merge-base "${1:-origin/main}" HEAD)
status=0

# Every commit, since a key deleted later is still in history; plus the final diff, which covers merges.
files=$({
  git -c core.quotePath=false log --name-only --diff-filter=AMR --format= "$base..HEAD"
  git -c core.quotePath=false diff --name-only --diff-filter=AMR "$base" HEAD
} | sort -u | grep -iE '(^|/)([^/]*\.env(\.[^/]+)?|\.secrets/.*|[^/]+\.(pem|p12|jks|keystore|key)|id_(rsa|ed25519)|credentials\.json)$' |
  grep -vE '(^|/)\.env\.example$|(^|/)src/test/' || true)
if [ -n "$files" ]; then
  printf 'Secret-bearing files added:\n%s\n' "$files"
  status=1
fi

# Prints only file names, so the scan itself never puts a secret in the log.
key='(AKIA|ASIA)[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{50}|rzp_live_[A-Za-z0-9]{10}|sk-ant-[A-Za-z0-9-]{20}|xox[baprs]-[A-Za-z0-9-]{10}|[0-9a-f]{36}NRAL|AIza[0-9A-Za-z_-]{35}'
hits=$({
  git -c core.quotePath=false log -p --text --no-textconv --no-ext-diff --format= "$base..HEAD"
  git -c core.quotePath=false diff --text --no-textconv --no-ext-diff "$base" HEAD
} | LC_ALL=C grep -aE "^\+\+\+ b/|^\+.*($key)" |
  LC_ALL=C awk '/^\+\+\+ b\// { file = substr($0, 7); next } { print file }' | sort -u || true)
if [ -n "$hits" ]; then
  printf 'Credential pattern added in:\n%s\n' "$hits"
  status=1
fi

[ "$status" -eq 0 ] && echo "No secrets found."
exit "$status"
