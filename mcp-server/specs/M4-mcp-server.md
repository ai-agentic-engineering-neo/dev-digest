# M4 — devdigest-mcp server (mcp)

Status: draft

## Problem

A coding agent such as Claude Code cannot ask DevDigest for a review. When a
user asks "review PR #3 with Security Reviewer, any critical findings?", the
agent guesses from the diff instead of running the configured DevDigest
reviewer and answering from its grounded findings.

## Goals

- A separate npm package `mcp-server/` with its own launch command `devdigest-mcp`,
  stdio transport, independent of `scripts/dev.sh` (it talks to the running
  API at `http://127.0.0.1:3001`; it is not started by it).
- Five tools: `devdigest_list_agents`, `devdigest_run_agent_on_pr`, `devdigest_get_findings`,
  `devdigest_get_conventions`, `devdigest_get_blast_radius` (stub here; made real
  by [M4-blast-radius.md](M4-blast-radius.md)).
- Every tool: a description that says when to call it, flat primitive
  arguments, a compact structured response (`structuredContent` matching a
  declared `outputSchema`), and errors that name the next step. Read tools
  carry `readOnlyHint: true`.
- Server `instructions` that say which tasks DevDigest tools are for.
- `/context` cost measured and recorded; GitHub MCP read-only in the demo.

## Non-goals

- No `list_prs` / `list_repos` (gh and GitHub MCP do this).
- No real blast radius in this spec; it is specified and built in
  [M4-blast-radius.md](M4-blast-radius.md), which adds the server route and
  contract fields it needs. No other server/API, contract or client change.
- No auth layer (the API is localhost-only). No LLM keys and no database
  access in the MCP process.
- No streaming of run progress beyond MCP progress notifications.

## Behaviour

Design source: `docs/superpowers/specs/2026-12-05-devdigest-mcp-design.md`.

### Launch

- `devdigest-mcp` (bin, after `npm link`) or `npm start --silent` from
  `mcp-server/` starts a stdio MCP server named `devdigest`. Claude Code
  picks it up from the committed project `.mcp.json` (`node
  mcp-server/bin/devdigest-mcp.mjs`, env `MCP_TOOL_TIMEOUT=150000`).
  `npm run call -- <tool> '<json args>'` calls one tool from the shell. It works from any
  working directory. Nothing but MCP frames is written to stdout; logs go to
  stderr. It does not call the API at start, so it starts even when the API
  is down.
- Env: `DEVDIGEST_API_URL` (default `http://127.0.0.1:3001`, loopback hosts
  only, otherwise the process exits with a message on stderr),
  `DEVDIGEST_RUN_TIMEOUT_S` (default 120).
- Instructions: "DevDigest is the local AI pull-request reviewer. Use its
  tools to list the configured reviewer agents, run a DevDigest review on a
  GitHub PR and read its findings, or get a repository's accepted coding
  conventions."

### Arguments (all flat)

`repo` = `"owner/name"` as imported in DevDigest (case-insensitive);
`pr` = positive integer PR number; `agent` = agent name (case-insensitive)
or id; `run_id` = UUID; `severity` = `CRITICAL | WARNING | SUGGESTION`;
`category` = free text; `limit` = 1–50 findings per review (default 10);
`offset` = 0+ (default 0).

### Tools

Every non-error result has `structuredContent` and a `content` text of one
summary line followed by the compact JSON of the structured result.

1. **devdigest_list_agents** — call first when the user names a DevDigest reviewer, to
   get its exact name/id. No args. Read-only. API `GET /agents`.
   Output `{ agents: [{ id, name, description, enabled, model }] }` — never
   the system prompt or output schema.
2. **devdigest_run_agent_on_pr** — runs a new DevDigest review of one PR with one
   agent and waits for it. Args `{ repo, pr, agent }`. Annotations
   `readOnlyHint: false, destructiveHint: false, idempotentHint: false,
   openWorldHint: true`. The only write tool.
   Flow: resolve repo (`GET /repos`) → PR (`GET /repos/:id/pulls`, by
   `number`, needs a stored `id`) → agent (`GET /agents`, must be enabled)
   → `POST /pulls/:prId/review {agentId}` → poll `GET /pulls/:prId/runs`
   every 2 s until the run is `done`, `failed` or `cancelled`, or the
   timeout. Sends MCP progress notifications when the client gave a
   `progressToken`. If the API already has this agent running on the PR, it
   waits for that run.
   Output `{ run_id, repo, pr, agent, status, verdict, score, counts,
   findings, total, next_offset }`, the review read from `GET /pulls/:prId/reviews`
   by `run_id`; the first 10 findings (CRITICAL first), the rest via
   `devdigest_get_findings` with `run_id` and `offset`.
   - Timeout: not an error; `status: "running"`, empty findings, text tells
     to call `devdigest_get_findings` later with the `run_id`.
   - Failed or cancelled run: error with the run's error text (or "no error
     text recorded"); next step: check the agent's model and key in DevDigest
     Settings.
   - Client cancels the call: waiting stops, the run keeps going; the error
     names `devdigest_get_findings` with the `run_id`.
3. **devdigest_get_findings** — returns the verdict and findings of a finished review.
   Args `{ repo, pr, run_id?, agent?, severity?, limit?, offset? }`. Read-only. API
   `GET /pulls/:prId/reviews`.
   Selection: `run_id` → that run's review; else `agent` → that agent's
   latest review; else the latest `kind: review` of **each** agent, so no
   agent's critical finding is hidden.
   Output `{ repo, pr, reviews: [{ run_id, agent, verdict, score,
   counts: { CRITICAL, WARNING, SUGGESTION }, findings: [{ severity,
   category, title, file, start_line, end_line, rationale, suggestion? }],
   total, next_offset }], pending_run? }`. `limit`/`offset` page the findings
   of each review after sorting and the severity filter; `total` is the
   filtered count, `next_offset` is null on the last page. Findings ordered CRITICAL → WARNING → SUGGESTION;
   dismissed findings excluded; counts are over non-dismissed findings,
   before the severity filter. Long text is capped (title 200, rationale and
   suggestion 800 characters).
   - `run_id` still running: not an error; `reviews: []`,
     `pending_run: { run_id, status: "running" }`, "call again shortly".
   - `run_id` failed/cancelled: error with the run's error text.
   - Unknown `run_id`: error listing the PR's recent run ids.
   - No review yet: not an error; `reviews: []`, next step `devdigest_run_agent_on_pr`.
4. **devdigest_get_conventions** — returns a repository's accepted coding conventions
   (the M2 set merged into the `repo-conventions` skill). Args
   `{ repo, category? }`. Read-only. API `GET /repos/:id/conventions`, keeps
   `status: accepted`; no LLM call.
   Output `{ repo, conventions: [{ category, rule, evidence_path,
   evidence_start_line }], last_scan_at }`. Empty: not an error; text "No
   accepted conventions — extract and accept them on the repo's Conventions
   page in DevDigest."
5. **devdigest_get_blast_radius** — which callers, HTTP endpoints and crons a PR's
   changed symbols reach. Args `{ repo, pr }`. Read-only. Shipped here as a
   stub that always returned an error; superseded by
   [M4-blast-radius.md](M4-blast-radius.md): it now calls
   `GET /pulls/:id/blast` and its output is `{ repo, pr, ...BlastRadius }`
   (the earlier `{ repo, pr, affected[] }` schema is replaced).

### Errors that name the next step

Every error result is `isError: true` with text `<message> Next: <step>`.

- API down: "DevDigest API is not reachable at <url>. Next: Start it with
  ./scripts/dev.sh from the repo root."
- Unknown repo: "Repo 'x/y' is not imported in DevDigest. Imported: a/b,
  c/d. Next: Import it in the DevDigest web app, or use one of the imported
  repos."
- Unknown PR: "PR #N not found in a/b. PRs known to DevDigest: #1, #3, …
  Next: Refresh the PR list in the DevDigest web app, or use a
  listed PR number."
- Unknown agent: "No agent named 'X'. Available: General Reviewer, Security
  Reviewer, … Next: Call devdigest_list_agents and pass an exact name or id."
- Disabled agent: names it; next step: enable it on the Agents page.
- API 4xx/5xx: the `error.code` and message of the API error body; 429 says
  to wait a minute.
- Lists in errors show at most 10 values and "… and N more".

## Changes

- Package: `mcp-server/` (new, npm): `bin/devdigest-mcp.mjs`, `src/{index,server,
  config,constants,errors,log,api-client,resolve,select,schemas}.ts`,
  `src/tools/{list-agents,run-agent-on-pr,get-findings,get-conventions,
  get-blast-radius,types,result}.ts`, `test/*.test.ts`, `README.md`,
  `AGENTS.md` + `CLAUDE.md` symlink, `INSIGHTS.md`, `docs/{README,
  architecture,context-measurements}.md`, `specs/`.
- Routes: none added or changed. Consumed: `GET /agents`, `GET /repos`,
  `GET /repos/:id/pulls`, `POST /pulls/:id/review`, `GET /pulls/:id/runs`,
  `GET /pulls/:id/reviews`, `GET /repos/:id/conventions` (and, since
  M4-blast-radius, `GET /pulls/:id/blast`).
- Tables: none.
- Contracts: none changed; responses are parsed with `Agent`, `Repo`,
  `PrMeta`, `ReviewRunResponse`, `RunSummary`, `ReviewRecord`,
  `ConventionList`, `ApiErrorBody` from `@devdigest/shared` (alias to
  `server/src/vendor/shared`).
- Env vars (MCP process only): `DEVDIGEST_API_URL`, `DEVDIGEST_RUN_TIMEOUT_S`.
- Repo wiring: `.github/workflows/mcp-server.yml` (paths `mcp-server/**`,
  `server/src/vendor/shared/**`), root `AGENTS.md` row,
  `docs/architecture.md`, `docs/README.md`, `TESTING.md`.
- Prompt slot fed to `reviewer-core`: none.

## Acceptance criteria

- [ ] MCP Inspector lists exactly 5 tools with input and output schemas;
      `readOnlyHint: true` on `devdigest_list_agents`, `devdigest_get_findings`,
      `devdigest_get_conventions`, `devdigest_get_blast_radius`; `devdigest_run_agent_on_pr` is not
      read-only and has `openWorldHint: true`.
- [ ] `devdigest-mcp` starts with its own command from any working
      directory, without `scripts/dev.sh`; initialize returns server name
      `devdigest` and the instructions; stdout carries only MCP frames.
- [ ] Claude Code, asked "review PR #3 with Security Reviewer, any critical
      findings?", completes `devdigest_list_agents → devdigest_run_agent_on_pr → devdigest_get_findings`
      and answers with real DevDigest findings (titles match the PR page).
- [ ] `devdigest_run_agent_on_pr` returns `{verdict, findings[]}` in one call; on
      timeout it returns `status: "running"` and the `run_id` for
      `devdigest_get_findings`.
- [ ] `devdigest_get_findings` returns the latest review of each agent by default,
      CRITICAL first, without dismissed findings; `severity` filters.
- [ ] `devdigest_get_conventions` returns only accepted conventions; empty is not an
      error and says where to accept them.
- [ ] `devdigest_get_blast_radius` behaves as specified in
      [M4-blast-radius.md](M4-blast-radius.md) (it replaced the stub error).
- [ ] Unknown agent, PR or repo responses are errors that list valid values
      or say how to find one (`devdigest_list_agents`, imported repos, known PRs); API
      down names `./scripts/dev.sh`.
- [ ] `/context` measurements (baseline, full GitHub MCP, limited toolsets,
      Tool Search, + devdigest) recorded in `mcp-server/docs/context-measurements.md`
      with the config used.
- [ ] GitHub MCP is configured read-only during the demo (config in the same
      doc).
- [ ] The MCP process holds no LLM key and no DB connection; it imports
      nothing from `server/` except `@devdigest/shared`.
- [ ] `npm run typecheck` and `npm test` pass in `mcp-server/` and in CI
      (`mcp-server.yml`), with no real API, LLM or GitHub call.

## Tests

See `TESTING.md`; all unit, hermetic (`fetch` injected as a fake).

| Criterion | Test |
|---|---|
| 5 tools, schemas, read-only hints, instructions | `test/server.test.ts` (InMemoryTransport + Client) |
| own command, any cwd, clean stdout | `test/stdio.test.ts` (self-skips without `server/package.json`) |
| run in one call; timeout → running | `test/run-agent-on-pr.test.ts` |
| latest per agent, order, dismissed, filter, running run_id | `test/select.test.ts`, `test/get-findings.test.ts` |
| accepted-only conventions; blast radius (see M4-blast-radius) | `test/read-tools.test.ts` |
| errors name the next step | `test/resolve.test.ts`, `test/api-client.test.ts` |
| config loopback-only | `test/config.test.ts` |
| Inspector, Claude Code chain, `/context`, GitHub read-only | manual, during the demo |

## Related specs

- [M4-blast-radius.md](M4-blast-radius.md) — makes `devdigest_get_blast_radius`
  real; it has server and client specs of the same name.
- Design: `docs/superpowers/specs/2026-12-05-devdigest-mcp-design.md`.
- Plan: `docs/plans/devdigest-mcp.md`.

## Open questions

- Exact Claude Code switch for Tool Search and the tool-timeout default are
  confirmed at demo time (`MCP_TOOL_TIMEOUT` raises the timeout).
- Whether to cap the number of findings per review if the demo shows large
  responses.
