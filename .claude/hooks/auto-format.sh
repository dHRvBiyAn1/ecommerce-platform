#!/usr/bin/env bash
# PostToolUse formatter for the edited file only. Exit 2 shows the problem to Claude; the edit stays.
set -uo pipefail
file=$(jq -r '.tool_input.file_path // empty')
[ -f "$file" ] || exit 0
# Resolve from the file, not CLAUDE_PROJECT_DIR, so edits in a worktree use that worktree.
root=$(git -C "$(dirname "$file")" rev-parse --show-toplevel 2>/dev/null) || exit 0
file=$(cd "$(dirname "$file")" && pwd -P)/$(basename "$file")
rel=${file#"$root"/}

case $rel in
  services/*/src/*.java | services/*/src/main/resources/*.yml | services/*/src/main/resources/*.yaml)
    module=$(cut -d/ -f1,2 <<<"$rel")
    pattern=$(sed 's/[][\.*^$+?(){}|]/\\&/g' <<<"$file") # spotlessFiles takes a regex
    cd "$root" && out=$(./mvnw -q -B -ntp -pl "$module" spotless:apply "-DspotlessFiles=$pattern" 2>&1)
    ;;
  frontend/ecommerce-app/src/*.ts | frontend/ecommerce-app/e2e/*.ts | frontend/ecommerce-app/src/*.html)
    cd "$root/frontend/ecommerce-app" && [ -x node_modules/.bin/eslint ] || exit 0
    out=$(node_modules/.bin/eslint --fix "$file" 2>&1)
    ;;
  *) exit 0 ;;
esac || { printf 'Formatter or linter failed on %s:\n%s\n' "$rel" "$(tail -n 30 <<<"$out")" >&2; exit 2; }
exit 0
