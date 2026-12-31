#!/usr/bin/env bash
# PreToolUse: blocks writes to .env* (except .env.example) and .secrets/. Exit 2 = deny.
# shortcut: Bash is matched by pattern, so an indirect write (script, variable) gets past; use sandbox.filesystem.denyWrite if that must hold
input=$(cat)
deny() {
  echo "Blocked: $1. The user edits .env* and .secrets/ by hand; propose the change to them, or edit .env.example." >&2
  exit 2
}
command -v jq >/dev/null || deny "jq is not installed, so this hook cannot check the call"
target=$(jq -r '.tool_input.file_path // .tool_input.notebook_path // .tool_input.command // empty' <<<"$input") ||
  deny "unreadable hook input"

if [ "$(jq -r .tool_name <<<"$input")" != Bash ]; then
  case "$target" in
    */.env.example | .env.example) ;;
    */.env | .env | */.env.* | .env.* | */.secrets/* | .secrets/*) deny "$target is a secret file" ;;
  esac
  exit 0
fi

# Drop .env.example so it never matches, and keep each command on its own segment.
cmd=$(tr '\n' ';' <<<"$target" | sed -E 's/\.env\.example//g')
secret="(\\.env(\\.[A-Za-z0-9_-]+)?|\\.secrets(/[^[:space:];|&\"']*)?)([[:space:];|&\"')]|\$)"
start="(^|[[:space:]/\"'=])"
writer='(tee|cp|mv|rm|ln|touch|truncate|install|chmod|dd|sed[[:space:]]+(-[A-Za-z]+[[:space:]]+)*-[A-Za-z]*i[^[:space:]]*|perl[[:space:]]+-[A-Za-z]*i[^[:space:]]*|git[[:space:]]+add)'
if [[ $cmd =~ \>[[:space:]]*[\"\']?([^[:space:]\;\|\&\"\']*/)?$secret ]] ||
  [[ $cmd =~ (^|[[:space:]\;\|\&\(/])$writer[[:space:]]([^\;\|\&]*$start)?$secret ]]; then
  deny "this command writes to a secret file"
fi
