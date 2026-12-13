# M4 — Blast Radius (mcp)

Status: draft

## Problem

`devdigest_get_blast_radius` is a stub that always returns an error, so a
coding agent asked "what can this PR break?" guesses from the diff. The API now
serves the PR's blast map at `GET /pulls/:id/blast`.

## Goals

- `devdigest_get_blast_radius { repo, pr }` returns the same map the PR page
  shows: changed symbols, and per symbol the callers, HTTP endpoints and crons
  it reaches, plus the degraded state.
- Output mirrors the shared `BlastRadius` contract plus `repo` and `pr`,
  defined with this package's own `zod` in `schemas.ts`.
- Read-only, no LLM call, one API request after resolving the repo and PR.

## Non-goals

- No prior-PRs tool (the `/prior` route stays UI-only).
- No server, client or contract change from this package.
- No new env var.

## Behaviour

1. Description: "Call before approving or reviewing a PR to see which callers,
   HTTP endpoints and crons its changed symbols reach; read-only, from the repo
   index." Title without "(not implemented yet)".
2. `resolveRepo(api, repo)` → `resolvePr(api, repo, pr)`; unknown repo,
   unknown PR and a PR without a stored id reuse the existing errors (they list
   repo names and PR numbers only, never titles).
3. `api.getBlastRadius(prId)` → `GET /pulls/:prId/blast`, parsed with the
   `BlastRadius` contract.
4. Result `ok(summary, { repo: repo.full_name, pr, ...blast })`:
   - summary line = `"Blast radius of <repo>#<pr>: <blast.summary>."`;
   - `degraded: true` → still `ok` (not an error); the summary adds
     `"Index is degraded (<reason>). Next: Resync the repo on its Project
     context page in DevDigest, then call again."`;
   - no downstream callers and not degraded → summary says no downstream
     callers were found.
5. API down, 404, 422 → the existing `ToolError` texts with `Next:`.

## Changes

- Tools: `devdigest_get_blast_radius` — input `{ repo: RepoArg, pr: PrArg }`
  (unchanged); output `BlastRadiusOutput = { repo, pr, changed_symbols[{ name,
  file, kind }], downstream[{ symbol, callers[{ name, file, line }],
  endpoints_affected[], crons_affected[] }], summary, degraded?, reason?,
  caller_limit? }` (replaces `{ repo, pr, affected[] }`); annotations
  `readOnlyHint: true, openWorldHint: false`.
- Routes consumed: `GET /pulls/:id/blast` → `BlastRadius`.
- Contracts used: `BlastRadius` (read-only here).
- Env vars added: none.
- Docs: `README.md:65` tool row; `specs/M4-mcp-server.md` (Goals, Non-goals,
  tool 5, criteria, tests table) stop calling the tool a stub/homework.

## Acceptance criteria

- [ ] `devdigest_get_blast_radius` on a known PR returns `structuredContent`
      that passes the SDK output validation and equals the route JSON plus
      `repo` and `pr` (same `downstream`).
- [ ] A degraded map is a non-error result whose text names the resync step.
- [ ] Unknown PR is an error that lists known PR numbers and names the next step.
- [ ] The tool stays read-only (`readOnlyHint: true`); the server still lists
      exactly 5 tools.
- [ ] `npm test` and `npm run typecheck` pass in `mcp-server/`.

## Tests

| Criterion | Test |
|---|---|
| success, degraded hint, unknown PR | `test/read-tools.test.ts` (replaces the stub test) |
| output passes SDK validation | `test/server-output.test.ts` (InMemoryTransport) |
| 5 tools, read-only hint | `test/server.test.ts` (unchanged) |
| API parse of the route | `test/api-client.test.ts` |

See [`TESTING.md`](../../TESTING.md).

## Related specs

- [server/specs/M4-blast-radius.md](../../server/specs/M4-blast-radius.md) — the route and contract.
- [client/specs/M4-blast-radius.md](../../client/specs/M4-blast-radius.md) — the same map in the UI.
- [M4-mcp-server.md](M4-mcp-server.md) — the server this tool belongs to.
- Plan: [docs/plans/m4-blast-radius.md](../../docs/plans/m4-blast-radius.md).

## Open questions

- None.
