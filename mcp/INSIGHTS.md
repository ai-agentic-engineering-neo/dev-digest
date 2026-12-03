# mcp — insights

Gotchas and lessons learned. Imported into CLAUDE.md, so keep it lean (~80 lines).
**Append-only**, written by the `engineering-insights` skill (`.claude/skills/engineering-insights`).
Format: `- **YYYY-MM-DD · title** → why → ALWAYS/NEVER do X. _(evidence: path + symbol)_` (one line, no line numbers).
Never edit or delete entries in a session; supersede with a new dated entry. Pruning is a human task.

## What Works

## What Doesn't Work
- **2026-12-02 · tsconfig `paths` `zod/*` → ./node_modules/zod/* breaks SDK registerTool types** → it resolves `zod/v3` to the .d.ts while the SDK resolves the .d.cts, giving two zod type copies: TS2589 'excessively deep' then tsc heap OOM → ALWAYS map only `zod` → ./node_modules/zod/index.d.cts and let `zod/*` resolve natively. _(evidence: mcp/tsconfig.json paths)_

## Codebase Patterns
- **`@devdigest/shared` resolves to `../server/src/vendor/shared`** (tsconfig `paths`, bundled into `dist/` by tsup) → a server contract change can break this package's typecheck and build.
- **2026-12-02 · No .mcp.json: the server is registered on demand** → Claude Code spawns every approved project .mcp.json stdio server at session start, and the user wants devdigest-mcp only when needed; local scope is keyed by the cwd project → NEVER re-add .mcp.json or wire MCP into dev.sh; register/unregister via `./scripts/mcp.sh connect|disconnect` run from the repo root with an absolute dist path. _(evidence: scripts/mcp.sh `connect`, plan 2026-12-01-mcp-server Ревізія 4)_

## Tool & Library Notes
- **Uses npm, not pnpm** (`package-lock.json`) → don't add a pnpm lockfile.
- **2026-12-02 · dependency-cruiser needs enhancedResolveOptions.exportsFields for the MCP SDK** → the SDK has only subpath `exports`, so `@modelcontextprotocol/sdk/server/mcp.js` stays unresolved and `mcp-sdk-at-edge`/`mcp-domain-pure` silently never fire → ALWAYS keep `exportsFields`/`conditionNames` in the config and prove a rule by adding a temporary violating import. _(evidence: mcp/.dependency-cruiser.cjs options)_
- **2026-12-02 · SDK 1.32 turns inputSchema validation failures into isError results** → registerTool with zod 3 raw shapes returns 'MCP error -32602: Input validation error' as a tool result (not a JSON-RPC error) → tests assert `isError`, not a thrown McpError; InMemoryTransport lives at `@modelcontextprotocol/sdk/inMemory.js`. _(evidence: mcp/src/tools/get-findings.ts)_
- **2026-12-02 · redact() is quadratic on one long whitespace-free token** → its .devdigest regex rescans from every start of a long no-space run (120k chars ≈ 1.2 s) and runs before capOutput → keep inputs bounded upstream and NEVER feed unbounded API text through redact. _(evidence: mcp/src/domain/redact.ts `redact`, mcp/test/get-conventions.test.ts)_
- **2026-12-02 · MCP Inspector versions** → `@modelcontextprotocol/inspector@0.17.0` crashes with ERR_MODULE_NOT_FOUND (cli/package.json) and 2.17.0 declares node ^22.23.4||^24.22.1||>=26.12.1 (EBADENGINE warning on Node 22.22/23, still works) → ALWAYS use `npx @modelcontextprotocol/inspector@latest --cli node mcp/dist/index.js --method tools/list` for a headless check. _(evidence: scripts/mcp.sh `inspect`, mcp/README.md MCP Inspector)_
- **2026-12-02 · Supersedes: "redact() is quadratic on one long whitespace-free token"** → fix F5 now caps before redacting (`capOutput(redact(capOutput(text)))` in makeResults), so redact only sees ≤30k chars; the outer cap stays because `<redacted-path>` is longer than what it replaces → NEVER reorder these calls; a path cut by the first cap may keep a short unredacted tail (security review item). _(evidence: mcp/src/tools/result.ts `makeResults`)_

## Recurring Errors & Fixes

## Session Notes
- **2026-12-02** · M4 devdigest-mcp: 5 tools over the API (text-only results), server routes GET /runs/:id + GET /repos/:id/conventions, own depcruise layers, on-demand scripts/mcp.sh; plan verified, docs written.

## Open Questions
