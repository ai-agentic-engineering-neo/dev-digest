# mcp — `@devdigest/mcp` (devdigest-mcp)

Local **stdio** MCP server that lets coding agents (Claude Code and other MCP
clients) use DevDigest: list reviewer agents, run one on a PR, read findings,
fetch repo conventions. It is a **thin HTTP client of the running DevDigest API**
(`DEVDIGEST_API_URL`, default `http://127.0.0.1:3001`). Spec:
[specs/M4-devdigest-mcp.md](specs/M4-devdigest-mcp.md). Plan:
[../docs/plans/2026-12-01-mcp-server.md](../docs/plans/2026-12-01-mcp-server.md).

## Commands (npm, run inside `mcp/`)

- `npm ci` then `npm run build`: bundles `dist/index.js` (tsup). `dist/` is
  git-ignored, so build once before Claude Code can start the server.
- `npm run typecheck`: `tsc --noEmit`
- `npm run arch`: layer boundaries (dependency-cruiser, `.dependency-cruiser.cjs`).
  Run with `nvm exec --silent npm run arch` (Node 22 from the root `.nvmrc`).
- `npm test`: hermetic vitest (SDK in-memory transport + fake API)
- **On demand only.** There is no `.mcp.json`: the server must not start with every
  Claude Code session. From the repo root: `./scripts/mcp.sh connect` (build if
  stale + `claude mcp add devdigest --scope local`), `disconnect`, `status`,
  `inspect` (MCP Inspector). Never wire it into `./scripts/dev.sh`.

## Rules

- **Thin client.** Never import `server/` code or touch the DB: the RunBus lives in
  the API process. The only shared code is `@devdigest/shared` contracts (alias to
  the **server** vendor copy). Business logic (reviews, verdicts, conventions
  selection, tenancy) stays in the server; this package only resolves, formats
  and protects output.
- **Layers** (enforced by `npm run arch`): `src/domain/` (pure: resolve, format,
  redact; no SDK, no `node:*`, no `process`) ← `src/api/` (HTTP adapter, `safeParse`
  of shared contracts; knows nothing about MCP) ← `src/tools/` (MCP protocol:
  registration, results via `tools/result.ts`, progress, abort) ← `src/server.ts`,
  `src/index.ts` (composition root). The MCP SDK is imported only in `tools/`,
  `server.ts`, `index.ts`.
- **stdout is the protocol.** Never `console.log`; log to stderr via `src/log.ts`.
- **Four tool-design principles:** outcome not operation (one call does the whole
  job); flat primitive arguments; compact structured output (≤ 10 findings by
  default, every text capped at 30,000 chars); errors lead forward (`isError: true`
  + the next step, e.g. "call list_agents").
- **Untrusted text** (findings, summaries, files from the repo clone) is wrapped
  with `wrapData()` in `<devdigest-data>` with the closing tag escaped. DevDigest
  skills are trusted workspace rules: not wrapped, shown in their own section.
  Never keyword-scan untrusted text as a defense.
- **Every outgoing text** goes through `toolText`/`toolError`, which apply
  `redact()` (home dir, `.devdigest` paths) and the output cap. No secrets, no
  `clone_path`, no `workspace_id` in output.
- `run_agent_on_pr` is the only write tool. Client cancellation stops waiting
  only; never call `/runs/:id/cancel`.
- Tests stay hermetic: no live API, LLM or GitHub.

## Documentation (read before changing)

- Overview, tools, setup → [README.md](README.md)
- Architecture decisions → [docs/](docs/)
- Feature specs → [specs/](specs/)
- API side (routes `GET /runs/:id`, `GET /repos/:id/conventions`) → [../server/CLAUDE.md](../server/CLAUDE.md)

## Insights

@INSIGHTS.md
