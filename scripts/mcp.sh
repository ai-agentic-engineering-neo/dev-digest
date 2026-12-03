#!/usr/bin/env bash
#
# DevDigest MCP server — on-demand registration with Claude Code.
#
#   ./scripts/mcp.sh build        # npm ci (if needed) + build mcp/dist
#   ./scripts/mcp.sh connect      # build if stale, register as `devdigest` (local scope)
#   ./scripts/mcp.sh disconnect   # remove the registration
#   ./scripts/mcp.sh status       # show whether it is registered
#   ./scripts/mcp.sh inspect      # build if stale, open the MCP Inspector
#
# Never starts the API (use ./scripts/dev.sh --no-client) and never writes secrets.
# DEVDIGEST_API_URL, if set, is passed to the server at registration time.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST="$ROOT/mcp/dist/index.js"
NAME="devdigest"

log()  { printf '\033[1;36m▸ %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m! %s\033[0m\n' "$*"; }

usage() { sed -n '2,11p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; }

need_claude() {
  command -v claude >/dev/null || { echo "claude CLI not found on PATH (install Claude Code first)" >&2; exit 1; }
}

build() {
  if [ ! -d "$ROOT/mcp/node_modules" ]; then
    log "installing mcp dependencies"
    (cd "$ROOT/mcp" && npm ci)
  fi
  log "building mcp"
  (cd "$ROOT/mcp" && npm run build)
}

is_stale() {
  [ -f "$DIST" ] || return 0
  [ -n "$(find "$ROOT/mcp/src" "$ROOT/server/src/vendor/shared" -type f -newer "$DIST" -print -quit 2>/dev/null)" ]
}

build_if_stale() {
  if is_stale; then build; else log "mcp/dist is up to date"; fi
}

registered() { (cd "$ROOT" && claude mcp get "$NAME" >/dev/null 2>&1); }

cmd="${1:-}"
case "$cmd" in
  -h|--help) usage ;;
  build) build ;;
  connect)
    need_claude
    build_if_stale
    if registered; then
      log "$NAME is already registered (use './scripts/mcp.sh disconnect' to remove)"
      exit 0
    fi
    env_args=()
    if [ -n "${DEVDIGEST_API_URL:-}" ]; then
      env_args=(-e "DEVDIGEST_API_URL=$DEVDIGEST_API_URL")
    fi
    (cd "$ROOT" && claude mcp add "$NAME" --scope local ${env_args[@]+"${env_args[@]}"} -- node "$DIST")
    log "registered $NAME (local scope)"
    echo "Next steps:"
    echo "  1. Start the API:   ./scripts/dev.sh --no-client"
    echo "  2. In Claude Code run /mcp (new sessions pick it up; in a running session use /mcp to reconnect)"
    ;;
  disconnect)
    need_claude
    if registered; then
      (cd "$ROOT" && claude mcp remove "$NAME" --scope local)
      log "removed $NAME"
    else
      log "$NAME is not registered; nothing to do"
    fi
    ;;
  status)
    need_claude
    if registered; then (cd "$ROOT" && claude mcp get "$NAME"); else echo "not connected"; fi
    ;;
  inspect)
    build_if_stale
    exec npx @modelcontextprotocol/inspector node "$DIST"
    ;;
  *) usage >&2; exit 2 ;;
esac
