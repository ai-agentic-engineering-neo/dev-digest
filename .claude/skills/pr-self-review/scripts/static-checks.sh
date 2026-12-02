#!/usr/bin/env bash
# Deterministic pre-pass. Run after collect-diff.sh. Writes static-findings.jsonl.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
OUT=.claude/pr-self-review
HERE="$(cd "$(dirname "$0")" && pwd)"
[ -f "$OUT/changes.patch" ] || { echo "run collect-diff.sh first" >&2; exit 3; }
: > "$OUT/static-findings.jsonl"

# 1) added-line rules
awk -F'\t' -v OFS='\t' -f "$HERE/static-checks.awk" "$OUT/changes.patch" \
  | jq -Rc 'split("\t") | {severity:.[0], rule:.[1], file:.[2], line:(.[3]|tonumber),
                           evidence:.[4], fix:.[5], source:"static", pre_existing:false}' \
  >> "$OUT/static-findings.jsonl"

emit() { # severity rule file evidence fix
  jq -nc --arg s "$1" --arg r "$2" --arg f "$3" --arg e "$4" --arg x "$5" \
    '{severity:$s, rule:$r, file:$f, line:null, evidence:$e, fix:$x, source:"static", pre_existing:false}' \
    >> "$OUT/static-findings.jsonl"
}

# 2) file-level rules (from name-status)
while IFS=$'\t' read -r st area path; do
  case "$path" in
    server/src/db/migrations/meta/_journal.json) ;;                 # legitimately grows with new migrations
    server/src/db/migrations/*)
      if [ "$st" = M ] || [ "$st" = D ]; then
        emit critical MIGRATION-EDIT "$path" "existing migration file status=$st" \
             "never edit/delete generated migrations; add a new one via pnpm db:generate"
      fi ;;
  esac
done < "$OUT/files.tsv"

for lock in pnpm-lock.yaml package-lock.json; do
  while IFS=$'\t' read -r st area path; do
    [ "$(basename "$path")" = "$lock" ] || continue
    dir="$(dirname "$path")"; manifest="$dir/package.json"; [ "$dir" = . ] && manifest=package.json
    if ! cut -f3 "$OUT/files.tsv" | grep -qx "$manifest"; then
      emit major LOCKFILE-WITHOUT-MANIFEST "$path" "lockfile changed, $manifest did not" \
           "lockfiles are never edited by hand; confirm this came from the package manager"
    fi
  done < "$OUT/files.tsv"
done

has_server_shared=$(cut -f3 "$OUT/files.tsv" | grep -c '^server/src/vendor/shared/' || true)
has_client_shared=$(cut -f3 "$OUT/files.tsv" | grep -c '^client/src/vendor/shared/' || true)
if [ "$has_server_shared" -gt 0 ] && [ "$has_client_shared" -eq 0 ]; then
  emit major SHARED-DRIFT server/src/vendor/shared "server shared contract changed, client copy untouched" \
       "if the UI uses the changed contract, mirror it into client/src/vendor/shared (LLM pass may escalate)"
elif [ "$has_client_shared" -gt 0 ] && [ "$has_server_shared" -eq 0 ]; then
  emit major SHARED-DRIFT client/src/vendor/shared "client shared copy changed, server source of truth untouched" \
       "server/src/vendor/shared is the source of truth — change it there first"
fi

echo "static findings: $(wc -l < "$OUT/static-findings.jsonl" | tr -d ' ') ($(jq -s '[.[]|select(.severity=="critical")]|length' "$OUT/static-findings.jsonl") critical)"
