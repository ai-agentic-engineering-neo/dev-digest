#!/usr/bin/env bash
# Collect everything that would end up in a PR: commits since the merge-base
# + staged + unstaged + untracked. Writes to .claude/pr-self-review/ (git-ignored).
#
# Usage: collect-diff.sh [base-branch]     (default: PR base via `gh`, else `main`)
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

BASE="${1:-}"
if [ -z "$BASE" ]; then
  BASE="$(gh pr view --json baseRefName -q .baseRefName 2>/dev/null || true)"
  BASE="${BASE:-main}"
fi
REF="$BASE"
git rev-parse --verify -q "origin/$BASE" >/dev/null && REF="origin/$BASE"
git rev-parse --verify -q "$REF" >/dev/null || { echo "base ref '$BASE' not found" >&2; exit 3; }
MB="$(git merge-base "$REF" HEAD)"

OUT=.claude/pr-self-review
mkdir -p "$OUT"
rm -f "$OUT"/files.tsv "$OUT"/changes.patch "$OUT"/static-findings.jsonl \
      "$OUT"/checks.jsonl "$OUT"/llm-findings.json "$OUT"/status.tmp

# area: which group of review skills applies to this path
classify() {
  case "$1" in
    server/clones/*|*/node_modules/*) echo ignore ;;
    server/src/vendor/shared/*|client/src/vendor/shared/*|reviewer-core/*) echo shared ;;
    server/*) echo backend ;;
    client/*) echo ui ;;
    e2e/*) echo e2e ;;
    *) echo other ;;
  esac
}

{
  git diff --name-status --no-renames "$MB" | awk -F'\t' '{print $1"\t"$2}'
  git ls-files --others --exclude-standard | awk '{print "A\t"$0}'
} | sort -t$'\t' -u -k2,2 > "$OUT/status.tmp"

: > "$OUT/files.tsv"
while IFS=$'\t' read -r st path; do
  area="$(classify "$path")"
  [ "$area" = ignore ] && continue
  printf '%s\t%s\t%s\n' "$st" "$area" "$path" >> "$OUT/files.tsv"
done < "$OUT/status.tmp"
rm -f "$OUT/status.tmp"

git diff --no-renames -U0 "$MB" > "$OUT/changes.patch"
git ls-files --others --exclude-standard -z | while IFS= read -r -d '' f; do
  git diff --no-index --no-renames -U0 -- /dev/null "$f" >> "$OUT/changes.patch" || true
done

jq -n --arg base "$BASE" --arg ref "$REF" --arg mb "$MB" --arg head "$(git rev-parse HEAD)" \
  '{base:$base, base_ref:$ref, merge_base:$mb, head:$head}' > "$OUT/meta.json"

echo "base: $REF (merge-base ${MB:0:8})  head: $(git rev-parse --short HEAD)"
echo "files by area:"
cut -f2 "$OUT/files.tsv" | sort | uniq -c | sed 's/^/  /'
[ -s "$OUT/files.tsv" ] || echo "  (no changes — nothing to review)"
