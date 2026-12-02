#!/usr/bin/env bash
# PreToolUse hook (Bash): blocks `gh pr create` unless a fresh, non-BLOCKED self-review report exists.
# Also usable by hand: gate.sh --check
# Exit 2 + stderr message = the harness blocks the tool call.
set -uo pipefail

if [ "${1:-}" != "--check" ]; then
  INPUT="$(cat 2>/dev/null || true)"
  CMD="$(printf '%s' "$INPUT" | jq -r '.tool_input.command // empty' 2>/dev/null || true)"
  printf '%s' "$CMD" | grep -Eq '(^|[;&|(])[[:space:]]*gh[[:space:]]+pr[[:space:]]+create' || exit 0
fi

cd "${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel)}" || exit 0
HERE="$(cd "$(dirname "$0")" && pwd)"
REPORT=.claude/pr-self-review/last-report.json

deny() { echo "pr-self-review gate: $1" >&2; exit 2; }

[ -f "$REPORT" ] || deny "no self-review report. Run /pr-self-review before opening a PR."

NOW="$("$HERE/fingerprint.sh")"
SAVED="$(jq -r '.fingerprint' "$REPORT")"
[ "$NOW" = "$SAVED" ] || deny "report is stale (code changed since the last review). Re-run /pr-self-review."

if [ "$(jq -r '.verdict' "$REPORT")" = "BLOCKED" ] && [ "$(jq -r '.overridden' "$REPORT")" != "true" ]; then
  N="$(jq -r '.counts.critical' "$REPORT")"
  deny "BLOCKED — $N critical finding(s). Fix them and re-run /pr-self-review. Do not open the PR or merge."
fi
exit 0
