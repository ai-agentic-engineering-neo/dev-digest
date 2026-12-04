#!/usr/bin/env bash
# Keep the two copies of @devdigest/shared identical.
#
#   server/src/vendor/shared   ← source of truth (also used by reviewer-core)
#   client/src/vendor/shared   ← mirror
#
# Usage:
#   ./scripts/sync-shared.sh          copy server → client (after editing the server copy)
#   ./scripts/sync-shared.sh --check  exit 1 if the copies differ (used in CI)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/server/src/vendor/shared"
DST="$ROOT/client/src/vendor/shared"

if [[ "${1:-}" == "--check" ]]; then
  if diff -r "$SRC" "$DST" >/dev/null; then
    echo "shared contracts: in sync"
    exit 0
  fi
  echo "shared contracts: server/src/vendor/shared and client/src/vendor/shared differ:" >&2
  diff -r "$SRC" "$DST" >&2 || true
  echo >&2
  echo "Edit the server copy, then run ./scripts/sync-shared.sh to mirror it." >&2
  exit 1
fi

if [[ -n "${1:-}" ]]; then
  echo "unknown argument: $1 (expected nothing or --check)" >&2
  exit 2
fi

rsync -a --delete "$SRC/" "$DST/"
echo "shared contracts: copied server → client"
