#!/usr/bin/env bash
# PostToolUse: formats the edited file with the project's own tools. Exit 2 shows errors to Claude.
command -v jq >/dev/null || { echo "jq is not installed; the edited file was not formatted." >&2; exit 2; }
file=$(jq -r '.tool_input.file_path // empty')
[ -f "$file" ] || exit 0
# From the file, not CLAUDE_PROJECT_DIR, so worktrees format their own copy.
cd "$(dirname "$file")" || exit 0
root=$(git rev-parse --show-toplevel 2>/dev/null) || exit 0
rel=$(git rev-parse --show-prefix)$(basename "$file")
cd "$root" || exit 0

case "$rel" in
  services/*/src/*.java | services/*/src/main/resources/*.yml | services/*/src/main/resources/*.yaml)
    module=$(cut -d/ -f1,2 <<<"$rel")
    regex=".*/$(sed 's/[.+$]/\\&/g' <<<"$rel")"
    out=$(./mvnw -q -B -ntp -pl "$module" spotless:apply "-DspotlessFiles=$regex" 2>&1) ;;
  frontend/ecommerce-app/src/*.ts | frontend/ecommerce-app/e2e/*.ts | frontend/ecommerce-app/src/*.html)
    cd frontend/ecommerce-app || exit 0
    if [ ! -x node_modules/.bin/eslint ]; then
      echo "ESLint is not installed, so $rel was not linted. Run: npm --prefix frontend/ecommerce-app ci --ignore-scripts" >&2
      exit 2
    fi
    out=$(node_modules/.bin/eslint --fix "${rel#frontend/ecommerce-app/}" 2>&1) ;;
  *) exit 0 ;;
esac
code=$?
[ "$code" -eq 0 ] && exit 0
printf 'Formatter/linter failed on %s:\n%s\n' "$rel" "$(grep -v '^Picked up' <<<"$out" | head -30)" >&2
exit 2
