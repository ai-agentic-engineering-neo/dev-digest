# mcp-server — `@devdigest/mcp-server` (`devdigest-mcp`)

stdio MCP server: a thin driving adapter over the DevDigest Fastify API (`http://localhost:3001`).
Five tools: `list_agents`, `run_agent_on_pr`, `get_findings`, `get_conventions`, `get_blast_radius`.
Tool spec (names, descriptions, schemas, annotations, errors): `README.md` and `src/tools/*.ts`.

## Stack
Node ≥22 · TypeScript 5.9 strict (NodeNext) · `@modelcontextprotocol/sdk` 1.x · zod 3 · vitest 2 · **npm**

## Commands
- `npm ci` · `npm run typecheck` · `npm run build` (writes `dist/`) · `npm test`
- `npm start`: runs `node dist/index.js`, waits for JSON-RPC on stdin. Needs `npm run build` first.
- `npm run inspect`: MCP Inspector UI. CLI check: `npx @modelcontextprotocol/inspector --cli node dist/index.js --method tools/list`
- The server is never started by `scripts/dev.sh`. Claude Code starts it from the root `.mcp.json`.

## Where things live
- `src/index.ts` entry (stdio) · `src/server.ts` `createServer`, `INSTRUCTIONS`, registers the 5 tools
- `src/tools/*.ts` one file per tool + `shared.ts` (input fields, `RunResult` output shape, `ok()`/`fail()`)
- `src/api.ts` HTTP client (`fetch` injected) · `src/api-schemas.ts` own zod schemas of the API fields used
- `src/resolve.ts` owner/name, PR number, agent name → ids (process-wide cache, misses not cached)
- `src/compact.ts` pure: sort, filter, cut, `buildRunResult` · `src/wait.ts` polling of `GET /pulls/:id/runs`
- `src/errors.ts` `ToolError` + `toToolError`: texts "what happened. what to do next."
- `test/*.test.ts` hermetic: `test/fetch-double.ts` is a route table instead of the network

## Rules (non-default)
- **stdout is JSON-RPC only.** No `console.log` in `src/`; log with `console.error`.
- **HTTP only.** Never import `server/src`, `vendor/shared` or `reviewer-core`. Keep own zod schemas.
- No business rules here: score, blockers, verdict come from the API. The one copied rule is
  "latest review of an agent" in `get_findings` without `run_id` (`latestReviewOf`).
- Every handler catches its own errors and returns `fail(err)` (`isError: true`, text with the next step).
- `run_agent_on_pr` never cancels a run (a cancel does not stop a review on the server).
- `DEVDIGEST_API_URL` must be loopback (`localhost`, `127.0.0.1`, `[::1]`), same as the API's Host guard.
- `get_blast_radius` proxies `GET /pulls/:id/blast` (seam: `fetchBlast`, opens the PR first). Returns `downstream` unchanged; only `changed_symbols` is cut (`BLAST_SYMBOLS_MAX`).
- Tool descriptions are English and follow "what it does → when to call → what it returns → what next".

## Gotchas
- `readOnlyHint: true` on `get_findings` / `get_blast_radius` is not strict: the first PR lookup makes the API
  sync the PR list from GitHub (`GET /repos/:id/pulls` writes).
- Inspector UI has a short request timeout; test `run_agent_on_pr` with a small `wait_seconds` (5-20).
- `check-layers` / `arch:check` cover `server/` only; this package is checked by `npm run typecheck` and the tests.
