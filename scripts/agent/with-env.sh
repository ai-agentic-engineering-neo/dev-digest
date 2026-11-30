#!/usr/bin/env bash
# Run a command with the toolchain resolved by the environment preflight first on PATH.
# Usage: scripts/agent/with-env.sh pnpm typecheck
# Fails closed (exit 3, nothing is run) when the project's required Node / package manager is unavailable.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
prefix="$(python3 "$here/envcheck.py" --print-path)" || { echo "with-env: environment preflight failed; command not run" >&2; exit 3; }
PATH="$prefix:$PATH" exec "$@"
