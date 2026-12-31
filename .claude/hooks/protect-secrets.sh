#!/usr/bin/env bash
# PreToolUse: denies any tool call that names .env* (except .env.example) or .secrets/. Exit 2 = deny.
# shortcut: a Bash path built from variables or a glob like .e* gets past, turn on sandbox.filesystem.denyWrite if that must hold
deny() {
  echo "Blocked: $1. The user handles .env* and .secrets/ by hand; ask them, or edit .env.example. If the name is only text (such as a commit message), reword it or pass it in a file." >&2
  exit 2
}
command -v jq >/dev/null || deny "jq is not installed, so this hook cannot check the call"
target=$(jq -r '.tool_input.file_path // .tool_input.notebook_path // .tool_input.command // empty') ||
  deny "unreadable hook input"

# Lower case because macOS disks ignore case. Compose may read .env through --env-file.
names=$(tr '[:upper:]' '[:lower:]' <<<"$target" |
  sed -E 's/\.env\.example/ENVEXAMPLE/g; s/--env-file[= ]+[^[:space:];|&<>]+/ENVFILE/g')
if grep -qE '(^|[^a-z0-9_)])\.(env|secrets)([^a-z0-9_]|$)' <<<"$names"; then
  deny "this call names a secret file"
fi
