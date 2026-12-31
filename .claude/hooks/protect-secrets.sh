#!/usr/bin/env bash
# PreToolUse guard: exit 2 blocks the call and shows stderr to Claude.
# shortcut: matches the text of the call, so an obfuscated command (cat .e*) gets through.
# Turn on Claude Code's sandbox if you need a real security boundary.
set -uo pipefail
block() { echo "Blocked by protect-secrets: $1" >&2; exit 2; }

input=$(cat)
tool=$(jq -er '.tool_name' <<<"$input" 2>/dev/null) || block "could not read the tool call (is jq installed?)"
target=$(jq -r '[.tool_input | .file_path, .notebook_path, .path, .glob, .command] | map(strings) | join("\n")' <<<"$input") \
  || block "could not read the tool input"

# Drop quotes and backslashes so "rm" -r\f reads as rm -rf. Join continued lines first.
text=${target//$'\\\n'/ }
text=$(tr -d "\"'\\\\" <<<"$text")

secret='(^|[^[:alnum:]_])\.env([^[:alnum:]_]|$)'
secret+='|\.secrets([^[:alnum:]_]|$)|config-repo/secrets'
secret+='|\.(pem|p12|jks|keystore)([^[:alnum:]_]|$)'
secret+='|(^|[^[:alnum:]_])id_(rsa|ed25519)([^[:alnum:]_]|$)'
secret+='|credentials\.json|\.aws/credentials|\.netrc|\.git-credentials'
grep -qiE "$secret" <<<"$text" && block "this targets an env, key, or credential file. Ask the user to handle it."

[[ $tool == Bash || $tool == Monitor ]] || exit 0

# Check each command in a chain on its own, so flags from one do not count for another.
while IFS= read -r part; do
  if grep -qE '(^|[^[:alnum:]_-])rm[[:space:]]' <<<"$part"; then
    args=" ${part#*rm} "
    if grep -qE '[[:space:]](-[[:alnum:]]*[rR][[:alnum:]]*|--recursive)[[:space:]]' <<<"$args" \
      && grep -qE '[[:space:]](-[[:alnum:]]*f[[:alnum:]]*|--force)[[:space:]]' <<<"$args"; then
      block "rm -rf is not allowed. Use ./mvnw clean, git worktree remove, or delete named files."
    fi
  fi
  if grep -qE '(^|[^[:alnum:]_-])git[[:space:]](.*[[:space:]])?push([[:space:]]|$)' <<<"$part" \
    && grep -qE '[[:space:]](-[[:alnum:]]*f[[:alnum:]]*|--force[^[:space:]]*|--mirror|\+[^[:space:]]+)([[:space:]]|$)' <<<"${part#*push}"; then
    block "force-push is not allowed. Pull, merge, and push normally."
  fi
done < <(tr ';&|()`' '\n' <<<"$text")
exit 0
