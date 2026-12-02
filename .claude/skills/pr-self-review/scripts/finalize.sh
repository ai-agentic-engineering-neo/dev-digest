#!/usr/bin/env bash
# Merge static + check + LLM findings, compute the verdict DETERMINISTICALLY, write last-report.json.
# The verdict is never taken from LLM prose.
#
# Usage: finalize.sh [--override "reason"]
# Exit: 0 = PASS (or overridden), 1 = BLOCKED
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
OUT=.claude/pr-self-review
HERE="$(cd "$(dirname "$0")" && pwd)"
OVERRIDE=""
while [ $# -gt 0 ]; do
  case "$1" in --override) OVERRIDE="${2:-}"; shift 2 ;; *) shift ;; esac
done

touch "$OUT/static-findings.jsonl" "$OUT/checks.jsonl"
[ -f "$OUT/llm-findings.json" ] || echo '{"skills_run":[],"skills_skipped":[],"findings":[]}' > "$OUT/llm-findings.json"
[ -f "$OUT/meta.json" ] || echo '{}' > "$OUT/meta.json"

jq -n \
  --slurpfile s "$OUT/static-findings.jsonl" \
  --slurpfile c "$OUT/checks.jsonl" \
  --slurpfile l "$OUT/llm-findings.json" \
  --slurpfile m "$OUT/meta.json" \
  --arg fp "$("$HERE/fingerprint.sh")" \
  --arg override "$OVERRIDE" \
  --arg at "$(date -u +%FT%TZ)" '
  def norm:
    . + {pre_existing: (.pre_existing // false)}
    | if .severity == "critical" and (((.evidence // "") == "") or ((.rule // "") == ""))
      then .severity = "major" | .note = "downgraded from critical: no evidence/rule cited"
      else . end;
  ($l[0] // {}) as $llm
  | (($s + $c + ($llm.findings // [])) | map(norm)) as $all
  | ($all | map(select(.severity == "critical" and (.pre_existing | not)))) as $blocking
  | {
      generated_at: $at,
      fingerprint: $fp,
      meta: ($m[0] // {}),
      skills_run: ($llm.skills_run // []),
      skills_skipped: ($llm.skills_skipped // []),
      counts: {
        critical: ($all | map(select(.severity=="critical" and (.pre_existing|not))) | length),
        major:    ($all | map(select(.severity=="major"    and (.pre_existing|not))) | length),
        minor:    ($all | map(select(.severity=="minor"    and (.pre_existing|not))) | length),
        pre_existing: ($all | map(select(.pre_existing)) | length)
      },
      verdict: (if ($blocking | length) > 0 then "BLOCKED" else "PASS" end),
      overridden: (($blocking | length) > 0 and $override != ""),
      override_reason: $override,
      findings: ($all | sort_by(
        (if .severity=="critical" then 0 elif .severity=="major" then 1 else 2 end),
        (.file // ""), (.line // 0)))
    }' > "$OUT/last-report.json"

# ---- human summary ----
jq -r '
  def icon: if .severity=="critical" then "🛑" elif .severity=="major" then "⚠️ " else "·" end;
  "## PR self-review — \(.verdict)" + (if .overridden then " (OVERRIDDEN: \(.override_reason))" else "" end),
  "critical \(.counts.critical) · major \(.counts.major) · minor \(.counts.minor) · pre-existing \(.counts.pre_existing)",
  "skills run: \(.skills_run | join(", ") | if . == "" then "(none)" else . end)",
  (if (.skills_skipped|length) > 0 then "skipped: " + (.skills_skipped | map("\(.skill) (\(.reason))") | join("; ")) else empty end),
  "",
  (.findings[] | select(.pre_existing|not) |
     "\(icon) [\(.severity)] \(.rule) — \(.file)\(if .line then ":\(.line)" else "" end)",
     "   evidence: \((.evidence // "") | gsub("\n"; " ⏎ ") | .[0:160])",
     (if .fix then "   fix: \(.fix)" else empty end),
     (if .note then "   note: \(.note)" else empty end)),
  (if .verdict == "BLOCKED" and (.overridden|not) then "\n⛔ BLOCKED: fix the critical findings, then re-run /pr-self-review. Do NOT open the PR and do NOT merge." else empty end)
' "$OUT/last-report.json"

verdict="$(jq -r 'if .verdict=="BLOCKED" and (.overridden|not) then "block" else "ok" end' "$OUT/last-report.json")"
[ "$verdict" = ok ]
