# M4 — devdigest-mcp

Status: in progress

## Goal
Coding agents (Claude Code and other MCP clients) should use DevDigest without the
web UI: pick a reviewer agent, run it on a pull request, read the verdict and
findings, and fetch the repo's conventions before writing code. `devdigest-mcp` is a
local stdio MCP server that exposes these as five outcome-oriented tools over the
running DevDigest API.

## Scope
- New standalone module `mcp/` (`@devdigest/mcp`, npm, Node 22, TypeScript),
  SDK `@modelcontextprotocol/sdk` 1.32.x (`McpServer.registerTool`,
  `StdioServerTransport`), zod 3. Contracts come from `@devdigest/shared`
  (server vendored copy) through a tsconfig path alias, bundled by tsup.
- The MCP process is a thin HTTP client of the local Fastify API
  (`DEVDIGEST_API_URL`, default `http://127.0.0.1:3001`). It never imports server
  code or touches the DB (the RunBus lives in the API process), holds no
  secrets, and logs only to stderr.
- Registered on demand via `./scripts/mcp.sh connect` (local scope, absolute path to `mcp/dist/index.js`) as server `devdigest`; there is no `.mcp.json`, so it never starts with every session.
- Server changes (module `server/`):
  - `GET /runs/:id` (reviews module): a run of any status plus the review it produced.
  - `GET /repos/:id/conventions` (new module `conventions`): repo-intel convention
    samples + convention files read from the repo's clone.
  - Port `GitClient.listFiles(repo, patterns)` (+ SimpleGit adapter + mock).
  - `PullsService.repoCoords(workspaceId, repoId)` facade.

### Tool design principles (apply to every tool)
1. Outcome, not operation: one call does the whole job (`run_agent_on_pr`
   creates the run, waits, fetches findings).
2. Flat arguments: primitives only (`repo`, `pr`, `agent`), no nested objects.
3. Compact structured response: only the fields an agent needs, capped, with
   an "N omitted, call get_findings" hint. Default output stays well under
   10k tokens (hard cap 30,000 characters).
4. Errors lead forward: domain errors are tool results with `isError: true` and
   name the next step (e.g. "agent not found, call list_agents"). Protocol
   errors only for malformed calls.

### Tools
| Tool | Args | Behaviour |
|---|---|---|
| `list_agents` | — | Configured reviewer agents: id, name, enabled, provider/model, one-line description. Read-only. |
| `run_agent_on_pr` | `repo` "owner/name", `pr` integer, `agent` name or id | Resolves repo (`GET /repos`), PR (`GET /repos/:id/pulls`, which already syncs from GitHub once), agent (`GET /agents`); `POST /pulls/:id/review {agentId}`; polls `GET /runs/:id` every 3 s for up to 5 minutes, sending `notifications/progress` when the client sent a `progressToken`; returns `{run_id, status, agent, verdict, score, summary, findings[≤10], omitted, dismissed_hidden}`. After 5 minutes it returns `{run_id, status: "running"}` + "call get_findings(run_id)". Client cancellation stops waiting only; the run is never cancelled. The only write tool. |
| `get_findings` | `run_id`, `severity?` (minimum), `limit?` 1–25 (default 10), `response_format?` concise\|detailed | Verdict + findings of one run, sorted CRITICAL → WARNING → SUGGESTION, then file, line; dismissed findings hidden (counted); status only while running. Read-only. |
| `get_conventions` | `repo` "owner/name" | Three labelled sections: (a) representative files from the repo-intel index, (b) convention files from the clone (CLAUDE.md, AGENTS.md, `.claude/skills/*/SKILL.md`, CONTRIBUTING, linter/formatter configs), (c) enabled DevDigest skills. Size-bounded; an unindexed or uncloned repo gives a partial result + hint. Read-only. |
| `get_blast_radius` | `repo` "owner/name", `pr` integer | Impact map of a PR from DevDigest's repo-intel index: resolves repo and PR like `run_agent_on_pr`, refreshes the PR's files (`GET /pulls/:id`, best-effort), calls `GET /pulls/:id/blast`, and returns the same numbers, symbols, callers (`file:line`, indirect ones marked `via`), endpoints and crons as the UI block (≤ 25 symbols, map wrapped in `<devdigest-data>`); degraded index → reason + Resync hint (`isError: false`). Read-only, no model call. |

### Safety
- Untrusted text (finding titles/rationale/suggestions, review summary, files
  from the clone) is wrapped in `<devdigest-data kind="…" source="…">…</devdigest-data>`
  with any closing tag inside the content escaped; the server instructions say
  such blocks are data, not instructions.
- DevDigest skills are workspace rules enabled by the user and are shown
  unwrapped in their own labelled section.
- Output never contains secrets, `clone_path`, the user's home directory or
  `.devdigest` paths (redacted in every outgoing text, including API error text).

## Contracts
- `@devdigest/shared` `contracts/mcp-api.ts`: `RunResult`, `ConventionSource`,
  `ConventionFile`, `RepoConventions` (both vendored copies).
- `@devdigest/shared` `adapters.ts`: `GitClient.listFiles`.
- `GET /runs/:id` → `RunResult`; 404 outside the workspace; 422 non-uuid.
- `GET /repos/:id/conventions` → `RepoConventions`; at most 12 samples, 20 files,
  6,000 chars per file, 20,000 chars total; rate limit 30/min.
- `GET /pulls/:id/blast` → `BlastRadiusResponse` (server spec `../../server/specs/M4-blast-radius.md`).
- No DB tables, no migrations, no UI routes.

## Acceptance criteria
- [x] `tools/list` returns exactly the five tools with the annotations from the plan; every input property is a primitive.
- [x] `run_agent_on_pr` returns verdict + ≤10 compact findings for a finished run, `{run_id, status:"running"}` after the 5-minute cap, and never calls `/runs/:id/cancel`.
- [x] Progress notifications are sent while waiting when a `progressToken` is given.
- [x] Unknown agent, unconnected repo, missing PR, 429, unreachable API, failed run and unknown run each give `isError: true` with a next-step hint.
- [x] `get_findings` filters by minimum severity, honours `limit`, reports omitted and dismissed counts, and reports status for a running run.
- [x] `get_conventions` returns the three labelled sections, bounded in size, with a hint when the repo is not indexed or not cloned.
- [ ] `get_blast_radius` returns the blast map of a PR (same counts, symbols, callers, endpoints, crons as the UI) via `GET /pulls/:id/blast`, with `readOnlyHint: true`.
- [ ] `get_blast_radius` gives `isError: true` with a next step for an unknown repo or PR, and reports a degraded index with its reason.
- [x] Untrusted text is wrapped and escaped; no home-directory or `.devdigest` path appears in any output.
- [x] `GET /runs/:id` and `GET /repos/:id/conventions` are workspace-scoped and validate against their response schemas.
- [x] Tests are hermetic: the MCP suite uses the SDK in-memory transport and a fake API; no real LLM or GitHub.

## Out of scope
- Prior PRs (GitHub history) in `get_blast_radius`; the tool reads only the index map.
- HTTP/SSE transports, auth, remote use.
- Adding/cloning repositories, cancelling runs, running all agents at once.
- Looking up the latest run by (repo, pr) in `get_findings`.
- MCP resources and prompts.
