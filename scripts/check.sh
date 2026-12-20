#!/usr/bin/env bash
# Quiet package checks for agents and people: one line per lane on success,
# the tail of the output on failure. The full log path is printed on failure.
#
#   scripts/check.sh <package> [lane ...] [-- <vitest filters>]
#   scripts/check.sh contracts
#
#   package: server | client | reviewer-core | mcp-server | agent-runner
#   lane:    typecheck | lint | deps | test | it | build  (default: every lane
#            the package has, except `it` and `build`)
#   filters: test file names or fragments, passed to vitest for `test` / `it`
#
#   scripts/check.sh server typecheck deps
#   scripts/check.sh server test -- test/blast-domain.test.ts
#   scripts/check.sh client test -- BlastRadius OverviewTab
#   scripts/check.sh server it -- test/blast.it.test.ts      (needs Docker)
#
# `build` exists only for agent-runner (ncc, no `.next`): `pnpm build` in client
# shares `.next` with `pnpm dev`; run it by hand. e2e has its own runner: ./scripts/e2e.sh.
# CHECK_TAIL=<n> changes how many lines of a failing lane are printed (60).
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TAIL="${CHECK_TAIL:-60}"
LOG_DIR="${TMPDIR:-/tmp}/devdigest-check"
mkdir -p "$LOG_DIR"

usage() {
  sed -n '2,19p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
  exit 2
}

[ $# -ge 1 ] || usage
pkg="$1"
shift

failed=0

# run <label> <dir> <command...>
run() {
  local label="$1" dir="$2"
  shift 2
  local log="$LOG_DIR/${label// /-}.log"
  local start=$SECONDS
  if (cd "$ROOT/$dir" && "$@") >"$log" 2>&1; then
    echo "ok    $label ($((SECONDS - start))s)"
  else
    failed=1
    echo "FAIL  $label ($((SECONDS - start))s) — \`$*\` in $dir/; last $TAIL lines, full log: $log"
    tail -n "$TAIL" "$log"
    echo "----"
  fi
}

if [ "$pkg" = "contracts" ]; then
  run "contracts in sync" . diff -r server/src/vendor/shared client/src/vendor/shared
  exit $failed
fi

case "$pkg" in
  server) default_lanes=(typecheck deps test) ;;
  client) default_lanes=(typecheck lint deps test) ;;
  reviewer-core | mcp-server) default_lanes=(typecheck test) ;;
  agent-runner) default_lanes=(typecheck test) ;;
  *) echo "unknown package: $pkg" >&2; usage ;;
esac

lanes=()
filters=()
while [ $# -gt 0 ]; do
  if [ "$1" = "--" ]; then
    shift
    filters=("$@")
    break
  fi
  lanes+=("$1")
  shift
done
[ ${#lanes[@]} -gt 0 ] || lanes=("${default_lanes[@]}")

VITEST=(vitest run --reporter=dot --bail=1)

for lane in "${lanes[@]}"; do
  label="$pkg $lane"
  case "$pkg:$lane" in
    server:typecheck | client:typecheck) run "$label" "$pkg" pnpm typecheck ;;
    reviewer-core:typecheck | mcp-server:typecheck) run "$label" "$pkg" npm run --silent typecheck ;;
    agent-runner:typecheck) run "$label" "$pkg" pnpm typecheck ;;
    agent-runner:build) run "$label" "$pkg" pnpm build ;;
    agent-runner:test) run "$label" "$pkg" pnpm exec "${VITEST[@]}" ${filters[@]+"${filters[@]}"} ;;
    client:lint) run "$label" "$pkg" pnpm lint ;;
    server:deps | client:deps) run "$label" "$pkg" pnpm deps:validate ;;
    server:test) run "$label" "$pkg" pnpm exec "${VITEST[@]}" --exclude '**/*.it.test.ts' ${filters[@]+"${filters[@]}"} ;;
    server:it)
      if [ ${#filters[@]} -eq 0 ]; then filters=(.it.test); fi
      run "$label" "$pkg" pnpm exec "${VITEST[@]}" "${filters[@]}"
      ;;
    client:test) run "$label" "$pkg" pnpm exec "${VITEST[@]}" ${filters[@]+"${filters[@]}"} ;;
    reviewer-core:test | mcp-server:test) run "$label" "$pkg" npx --no-install "${VITEST[@]}" --passWithNoTests ${filters[@]+"${filters[@]}"} ;;
    *)
      failed=1
      echo "FAIL  $label — $pkg has no \`$lane\` lane (has: ${default_lanes[*]}$([ "$pkg" = server ] && echo ' it'))"
      ;;
  esac
done

exit $failed
