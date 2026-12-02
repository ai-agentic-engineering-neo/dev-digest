#!/usr/bin/env bash
# Typecheck (and optionally test) only the packages touched by the diff.
# Usage: run-checks.sh [--with-tests]
# A failing typecheck/test is a critical finding. Missing node_modules => skipped, not failed.
set -uo pipefail
cd "$(git rev-parse --show-toplevel)"
OUT=.claude/pr-self-review
[ -f "$OUT/files.tsv" ] || { echo "run collect-diff.sh first" >&2; exit 3; }
WITH_TESTS=0; [ "${1:-}" = "--with-tests" ] && WITH_TESTS=1
: > "$OUT/checks.jsonl"

pm_for() { case "$1" in server|client) echo pnpm ;; *) echo npm ;; esac; }

run() { # pkg label cmd...
  local pkg="$1" label="$2"; shift 2
  local log; log="$(cd "$pkg" && "$@" 2>&1)"; local rc=$?
  if [ $rc -eq 0 ]; then
    echo "ok   $pkg $label"
  else
    echo "FAIL $pkg $label"
    jq -nc --arg f "$pkg" --arg r "$label" --arg e "$(printf '%s' "$log" | tail -n 15)" \
      '{severity:"critical", rule:("CHECK-"+$r), file:$f, line:null, evidence:$e,
        fix:"make it pass before opening the PR", source:"check", pre_existing:false}' \
      >> "$OUT/checks.jsonl"
  fi
}

for pkg in server client reviewer-core e2e; do
  cut -f3 "$OUT/files.tsv" | grep -q "^$pkg/" || continue
  if [ ! -d "$pkg/node_modules" ]; then echo "skip $pkg (deps not installed)"; continue; fi
  pm="$(pm_for "$pkg")"
  if [ "$pm" = pnpm ]; then
    run "$pkg" TYPECHECK pnpm typecheck
    [ $WITH_TESTS -eq 1 ] && run "$pkg" TEST pnpm test
  else
    run "$pkg" TYPECHECK npm run typecheck --silent
    [ $WITH_TESTS -eq 1 ] && run "$pkg" TEST npm test --silent
  fi
done
exit 0
