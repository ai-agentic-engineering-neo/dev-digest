#!/usr/bin/env bash
# PostToolUse hook (Edit|Write|MultiEdit): onion-architecture check on the edited file.
#
# When Claude edits a .ts file under server/src or reviewer-core/src, run
# dependency-cruiser on just that file (with the legacy baseline ignored) and,
# if the edit introduced a forbidden import, exit 2 so the violation is fed back
# to Claude right away instead of waiting for CI. Anything else exits 0 silently.
# Rules: .claude/skills/onion-architecture (OA-*), config: server/.dependency-cruiser.cjs
set -uo pipefail

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
server="$repo/server"

# Pick a Node the depcruise CLI accepts (^20.12 || ^22 || >=24; it refuses 23).
pick_node() {
  local major
  major="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
  if [[ "$major" != "23" && "$major" != "0" ]]; then command -v node; return; fi
  local candidate
  for candidate in "$HOME"/.nvm/versions/node/v22.*/bin/node "$HOME"/.nvm/versions/node/v24.*/bin/node \
                   /opt/homebrew/opt/node@22/bin/node /usr/local/opt/node@22/bin/node; do
    [[ -x "$candidate" ]] && { echo "$candidate"; return; }
  done
}

node_bin="$(pick_node)"
[[ -z "$node_bin" ]] && exit 0   # no compatible Node: CI still enforces the rules

file="$("$node_bin" -e '
  let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
    try { const j = JSON.parse(s); process.stdout.write(j.tool_input?.file_path ?? j.tool_response?.filePath ?? ""); }
    catch { /* not JSON: ignore */ }
  });')"

case "$file" in
  "$server"/src/*.ts|"$repo"/reviewer-core/src/*.ts) ;;
  *) exit 0 ;;
esac
[[ "$file" == *.test.ts || ! -f "$file" ]] && exit 0

depcruise="$server/node_modules/dependency-cruiser/bin/dependency-cruise.mjs"
[[ -f "$depcruise" ]] || exit 0  # deps not installed

rel="$("$node_bin" -e 'console.log(require("node:path").relative(process.argv[1], process.argv[2]))' "$server" "$file")"

out="$(cd "$server" && "$node_bin" "$depcruise" "$rel" \
  --config .dependency-cruiser.cjs \
  --ignore-known .dependency-cruiser-known-violations.json \
  --output-type err 2>&1)"
status=$?

if [[ $status -ne 0 ]]; then
  {
    echo "Onion-architecture violation in ${rel} (see .claude/skills/onion-architecture, rules OA-*):"
    echo "$out" | grep -E "error|warn" | grep -v "^$" | head -20
    echo "Fix the import (point it inward, or go through a port/repository/service). Do NOT add it to the baseline."
  } >&2
  exit 2
fi
exit 0
