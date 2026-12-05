# mcp — devdigest-mcp

Local stdio MCP server for Claude Code: a thin adapter over the DevDigest HTTP API (`127.0.0.1:3001`).
MCP SDK v2 (`@modelcontextprotocol/server`) · Zod 4 (not 3: SDK v2 needs it) · Vitest 2 · npm · ESM
Usage and tools: [README.md](README.md) · spec and tool contracts: [specs/M4-mcp.md](specs/M4-mcp.md) · root rules: [../CLAUDE.md](../CLAUDE.md)

## Commands
- `npm run typecheck` (also compiles the drift test via `tsconfig.drift.json`) · `npm run build` · `npm test`
- `npm test` builds `dist/` itself for the stdio smoke test. Manual check: `npx @modelcontextprotocol/inspector node dist/index.js`

## Map
- `src/index.ts` stdio entry · `src/server.ts` instructions + tool registration · `src/tools/*` one file per tool
- `src/api/` HTTP client + boundary schemas · `src/resolve.ts` owner/name, #n, agent → ids · `src/format.ts` projection + budget

## Boundaries (binding)
`mcp/` is a presentation adapter over the DevDigest HTTP API. It may translate identifiers, orchestrate and poll API
calls, project/truncate/filter responses for display, and word errors. It must not decide which reviews or runs
count, whether to start or reuse a run, or compute verdicts/scores/severity. If the web UI would need the same rule,
it belongs in `server/` (domain/service) behind an endpoint. Never import `server/src` at runtime.

## Conventions
- Tool names, descriptions, schemas, annotations and error texts follow "Tool contracts" in the spec; tests assert
  them verbatim, so change the spec and the tests together.
- Inputs are flat primitives (string, integer, boolean, string enum). Every failure returns `isError: true` with
  `{error, next}` naming the next action.
- Responses stay concise: typical ≤12k chars, any ≤40k (`enforceBudget`); text block = compact JSON of
  `structuredContent`.
- Tests are hermetic: injected `fetch` fake and fake clock; never a real API or LLM.

## Do not touch
- stdout is the protocol channel: no `console.*`, log only through `src/log.ts` (stderr).
- `DEVDIGEST_API_URL` stays loopback-only (`src/config.ts`).

## Gotchas
- `ctx.mcpReq.signal` also aborts when the connection closes (`SdkError` `ConnectionClosed`). Only a client cancel of
  a run this call started may `POST /runs/:id/cancel`; attached runs and connection close never cancel.
- The drift test maps `zod` to `zod/v3` for the shared kernel; boundary schemas import `'zod/v4'` so they keep Zod 4
  types there. Keep those paths in `tsconfig.drift.json` only, never in `tsconfig.json` or the build config.
- `dist/` is gitignored and `.mcp.json` runs `mcp/dist/index.js`: rebuild after pulling (`npm --prefix mcp run build`).

## Docs (linked, open when relevant)
[specs/](specs/) · [INSIGHTS.md](INSIGHTS.md)
