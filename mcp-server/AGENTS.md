# mcp-server — `devdigest-mcp`

Local stdio MCP server: five tools that let a coding agent (Claude Code) list
DevDigest reviewer agents, run a review on a PR, and read findings and
conventions, over the running local API. Repo-wide rules are in
[../AGENTS.md](../AGENTS.md); usage and the tool list in [README.md](README.md).
Do not repeat them here.

## Commands (npm, run from `mcp-server/`)

```sh
npm test            # vitest, fetch faked, no API/LLM/GitHub
npm run typecheck   # also the build; the package emits no JS
npm run inspect     # MCP Inspector 0.22.0 on the bin (needs the API for real calls)
npm run call -- devdigest_list_agents '{}'   # one tool call from the shell
```

## Where things live

- `bin/devdigest-mcp.mjs` — entry: registers tsx with this tsconfig, imports `src/index.ts`
- `src/index.ts` — config, real clock, stdio transport; `src/server.ts` — `createServer`, tool registration
- `src/tools/` — one file per tool; `types.ts` (`ToolDeps`, `ToolDefinition`), `result.ts` (`ok`)
- `src/api-client.ts` — one method per API route, every response parsed with a shared contract
- `src/resolve.ts` — `owner/name`, PR number, agent name → API ids
- `src/select.ts` — pure sorting, filtering, paging and summary text
- `src/schemas.ts` — MCP-facing input/output schemas; `src/config.ts` — env; `src/errors.ts` — `ToolError`

## Conventions

- stdout is MCP frames only. Log with `log()` (stderr); never `console.log`.
- No import from `server/` except `@devdigest/shared` through the alias. No
  LLM keys, no DB access: the tools have exactly the local API's powers.
- Parse every API response with its contract in `api-client.ts`; tool code
  trusts the parsed types. Never pass a contract schema to `registerTool`:
  tool schemas live in `schemas.ts`, built with this package's `zod`.
- A tool failure is a `ToolError(message, next)`: the text always names the
  next step. Non-error results carry `structuredContent` matching the tool's
  `outputSchema`.
- `process.env` is read only in `config.ts`. Read tools carry `readOnlyHint: true`.
- Tools get `ToolDeps` (API, config, `sleep`, `now`) injected; tests use fakes.

## Gotchas

- tsx finds a tsconfig from the cwd; launch through the bin, which passes
  this package's tsconfig, so the alias works from any directory.
- The bin's tsx `register({ tsconfig })` applies this package's `paths` to the
  shared contract files too, so their `zod` import resolves to
  `mcp-server/node_modules`; `server/node_modules` is not needed. They load as
  ESM only because `server/package.json` (`"type": "module"`) is beside them.
  Vitest gets the same mapping from the `zod` alias in `vitest.config.ts`.
- A tool with an `outputSchema` must return `structuredContent` on every
  non-error result, or the SDK rejects the call.
- `server.registerTool`'s generic types hit TS2589 on our shapes; `server.ts`
  calls it through a loose signature.
- Inspector 2.x needs a newer Node than 24.15; the script pins 0.22.0.

## Do not touch

- `../server/src/vendor/shared` from here — contracts are read-only for this package.

## Read when

- Adding or changing a tool → read `specs/M4-mcp-server.md` and `docs/architecture.md`.
- Writing tests → read `../TESTING.md`.
- Before starting → read `INSIGHTS.md`; treat it as high-confidence guidance.
- When a task ends or something non-obvious happens → run the
  `engineering-insights` skill (appends to `INSIGHTS.md`).
