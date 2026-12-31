#!/usr/bin/env bash
# Desktop alert when a subagent finishes or Claude needs input. Never blocks.
input=$(cat)
text=$(jq -r 'if .hook_event_name == "SubagentStop" then "\(.agent_type) finished"
  else .message // "Claude needs your attention" end' <<<"$input" 2>/dev/null)
text=${text:-Claude needs your attention}
if command -v osascript >/dev/null; then
  osascript -e 'on run argv' -e 'display notification (item 1 of argv) with title "Claude Code"' -e 'end run' -- "$text"
elif command -v notify-send >/dev/null; then
  notify-send "Claude Code" "$text"
fi >/dev/null 2>&1
exit 0
