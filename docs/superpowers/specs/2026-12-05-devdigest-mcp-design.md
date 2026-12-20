# devdigest-mcp — local stdio MCP server for DevDigest (design)

On approval this design is saved as `docs/superpowers/specs/2026-12-05-devdigest-mcp-design.md`
and as the package spec `mcp/specs/M4-mcp-server.md` (repo rule: a milestone feature starts from a spec).

## Context / why

Lab assignment (M4 on the roadmap, README.md:101 names `devdigest-mcp`). Goal: Claude Code can run a
DevDigest review on a PR with a chosen reviewer agent and answer from **real DevDigest findings**, not
its own guesses. Target scenario: "Review PR #3 in repo X with Security Reviewer and tell me if there
are critical findings" → `list_agents → run_agent_on_pr → get_findings`.

Also part of the lab: check the server in MCP Inspector, connect it to Claude Code, record `/context`
numbers (baseline, full GitHub MCP, limited toolsets, Tool Search), GitHub MCP read-only during the demo.

## Goals
- Separate package, separate launch command, stdio transport, independent of `scripts/dev.sh`
  (it *talks to* the running API, but is not started by it).
- Five tools: `list_agents`, `run_agent_on_pr`, `get_findings`, `get_conventions`, `get_blast_radius` (stub).
- Each tool: description says *when* to call it; clear arg schema; compact structured response;
  errors that name the next step; read tools carry `readOnlyHint: true`.
- Server `instructions`: 1–2 sentences on which tasks DevDigest tools are for (main signal for Tool Search).

## Non-goals
- No `list_prs` / `list_repos` (gh / GitHub MCP already do this; would add schemas without value).
- No real blast radius (homework). No server/API changes. No auth layer (API is localhost-only).
- No streaming of run progress beyond optional MCP progress notifications.

## Anti-goals (failure even if it "works")
- The model answering with invented findings: every finding in a response comes from the API.
- MCP process holding LLM keys or DB access (powers must stay = what the local API allows).
- Anything written to stdout except MCP protocol frames (breaks stdio).
- Dumping huge payloads (system prompts, full diffs, evidence snippets) into context.

## Approaches (decided: A)
- **A. Thin HTTP client over the running API — chosen.** New npm package `mcp/`, calls `http://127.0.0.1:3001`,
  parses responses with `@devdigest/shared` Zod schemas via tsconfig alias (same as reviewer-core).
  No keys, no DB. Cost: needs `./scripts/dev.sh` running — the error says so.
- B. Import server services in-process — rejected: DB + secrets in the MCP process, heavy deps, stdout pollution.
- C. MCP endpoint inside Fastify (Streamable HTTP) — rejected: contradicts stdio + separate launch.

## Course design principles (from the lab slides) — every tool follows them
1. **Result, not operation** — run_agent_on_pr itself creates the run, waits, and returns findings.
2. **Flat arguments** — `repo`, `pr`, `agent` as separate primitives; no nested objects.
3. **Compact structured response** — `{verdict, findings[]}` with only the needed fields, never a raw dump.
4. **Error leads on** — instead of a bare 404: "agent not found, call list_agents".
`list_agents` is where the model gets a valid agent id. `get_conventions` = the L02 `repo-conventions`
content: the accepted M2 conventions (the same set `POST /repos/:id/conventions/skill` merges into the
`repo-conventions` skill).

## Decided with the user
- Approach A.
- `get_conventions` returns only **accepted** M2 conventions from `GET /repos/:id/conventions` (no LLM call).

## Design

### Package layout (`mcp/`, npm, ESM, Node ≥ 22, TS 5.9, Zod 3, Vitest 2)
```
mcp/
  package.json        name devdigest-mcp, bin devdigest-mcp, scripts: start, typecheck, test, inspect
  tsconfig.json       copy of reviewer-core's, paths @devdigest/shared → ../server/src/vendor/shared
  AGENTS.md (+ CLAUDE.md symlink), README.md, specs/README.md, specs/M4-mcp-server.md
  docs/context-measurements.md
  src/index.ts        entry: build server, connect StdioServerTransport; logs → stderr only
  src/server.ts       McpServer({name:'devdigest', version}, {instructions}); registers tools
  src/config.ts       DEVDIGEST_API_URL (default http://127.0.0.1:3001), poll interval 2s, run timeout 300s
  src/api-client.ts   fetch wrapper: JSON + Zod parse; maps ECONNREFUSED / ApiErrorBody to ToolError
  src/resolve.ts      repo "owner/name" → Repo; PR number → PR uuid; agent name|id → Agent
  src/errors.ts       ToolError(message, hint) → { isError: true, content: [text "…  Next: …"] }
  src/tools/{list-agents,run-agent-on-pr,get-findings,get-conventions,get-blast-radius}.ts
  test/*.test.ts      fetch mocked; no real API/LLM
```
Deps: `@modelcontextprotocol/sdk` (v1.x, Zod-3 compatible), `zod ^3.25`; dev: `tsx`, `typescript`, `vitest`, `@types/node`.
Launch: `npm start --silent` / bin → `tsx src/index.ts` (not built, like reviewer-core).
Inspector: `npm run inspect` → `npx @modelcontextprotocol/inspector tsx src/index.ts`.
Claude Code: `claude mcp add devdigest -- npx tsx <abs>/mcp/src/index.ts` (documented in README).

### Server instructions (exact intent)
"DevDigest is the local AI pull-request reviewer. Use its tools to list the configured reviewer agents,
run a DevDigest review on a GitHub PR and read its findings, or get a repository's accepted coding conventions."

### Tools

Common args: `repo` = `"owner/name"` string; `pr` = positive int (PR number); IDs are UUIDs.
All responses: `structuredContent` (declared `outputSchema`) + short text summary in `content`.

1. **list_agents** — *Call first when the user names a DevDigest reviewer, to get its exact name/id.*
   No args. `readOnlyHint: true`. API `GET /agents`.
   Output: `{ agents: [{ id, name, description, enabled, model }] }` (no system_prompt / output_schema).

2. **run_agent_on_pr** — *Runs a DevDigest review of one PR with one agent and waits for it to finish.*
   Args `{ repo, pr, agent }` (agent = name, case-insensitive, or id). `readOnlyHint: false`,
   `destructiveHint: false`, `idempotentHint: false`, `openWorldHint: true` (calls an LLM).
   Flow: resolve repo (`GET /repos`) → PR (`GET /repos/:id/pulls`, match `number`, need non-null `id`)
   → agent (`GET /agents`, must be enabled) → `POST /pulls/:prId/review {agentId}` → take run_id
   → poll `GET /pulls/:prId/runs` every 2s until that run's status ∈ done|failed|cancelled or the
   timeout (`DEVDIGEST_RUN_TIMEOUT_S`, default 240). Each poll sends an MCP progress notification when the
   client gave a progressToken (lets Inspector's "reset timeout on progress" keep the call alive).
   Always starts a new run (that is what the tool is for); the API itself reuses an in-flight run for
   the same PR+agent. Description tells the model to use get_findings for an existing review instead.
   Output ("result, not operation" — creates the run, waits, fetches findings in one call):
   `{ run_id, repo, pr, agent, status, verdict, score, counts, findings: [...same compact shape as get_findings] }`
   (from `GET /pulls/:prId/reviews` filtered by run_id). The only write tool.
   Timeout: not an error — status `running`, hint to call get_findings later with the run_id.
   Failed run: `isError` with the run's `error` text + hint (check model/key in DevDigest Settings).

3. **get_findings** — *Returns the verdict and findings of a finished DevDigest review.*
   Args `{ repo, pr, run_id?, agent?, severity? }` (severity filter `CRITICAL|WARNING|SUGGESTION`). `readOnlyHint: true`.
   (No API route reads by run alone, so repo+pr are required.) Selection: run_id → that run;
   else agent → that agent's latest review; else the latest `kind:'review'` **per agent**, so a critical
   finding from another agent is never hidden.
   API `GET /pulls/:prId/reviews`. Output:
   `{ repo, pr, reviews: [{ run_id, agent, verdict, score, counts: {CRITICAL, WARNING, SUGGESTION}, findings: [{ severity, category, title, file, start_line, end_line, rationale, suggestion? }] }] }`
   findings ordered CRITICAL→SUGGESTION; dismissed findings excluded.
   If run_id has no review yet: look it up in `GET /pulls/:prId/runs` → `running` returns a non-error
   "still running, call get_findings again shortly"; `failed`/`cancelled` → isError with the run's error;
   unknown run_id → isError listing the PR's recent run ids.

4. **get_conventions** — *Returns a repository's accepted coding conventions from DevDigest.*
   Args `{ repo, category? }`. `readOnlyHint: true`. API `GET /repos/:id/conventions`, keep `status:'accepted'`.
   Output: `{ repo, conventions: [{ category, rule, evidence_path, evidence_start_line }], last_scan_at }`.
   Empty: not an error; text hint "No accepted conventions — extract and accept them on the repo's Conventions page in DevDigest."

5. **get_blast_radius** — *(Not implemented yet) which code a PR's changes can affect.*
   Args `{ repo, pr }`. `readOnlyHint: true`. Always `isError: true`: "get_blast_radius is not implemented
   yet (planned in homework). Use get_findings for the review result." Schema final, so homework only swaps the body.

### Errors that name the next step
- API down → "DevDigest API is not reachable at <url>. Start it with ./scripts/dev.sh from the repo root."
- Unknown repo → "Repo 'x/y' is not imported in DevDigest. Imported: a/b, c/d. Import it in the DevDigest web app."
- Unknown PR → "PR #N not found in a/b. Open PRs known to DevDigest: #1 title, #3 title…" (+ hint to refresh in web app).
- Unknown agent → "No agent named 'X'. Available: General Reviewer, Security Reviewer, … (call list_agents)."
- Disabled agent → name it, hint to enable in Agents page.
- API 4xx/5xx → `error.code` + message from `ApiErrorBody`.

### Tests (typological)
- `run_agent_on_pr` happy path with mocked fetch (start → running → done) returns structured verdict.
- Unknown agent / unknown PR → isError text lists valid values.
- API unreachable → hint mentions `./scripts/dev.sh`.
- `get_findings` severity ordering/filter; `get_conventions` accepted-only.
- In-memory MCP client (`InMemoryTransport`) lists 5 tools with readOnlyHint set correctly.

### Repo wiring
- `.github/workflows/mcp.yml` with `paths: [mcp/**, server/src/vendor/shared/**]`, runs typecheck + test.
- Root `AGENTS.md` table row for `mcp/`; `docs/architecture.md` short section; `server/README.md` untouched.

### `/context` measurements and read-only GitHub MCP (docs/context-measurements.md)
Table to fill during the demo: baseline (no MCP); + full GitHub MCP; + GitHub MCP with limited toolsets
(e.g. `GITHUB_TOOLSETS=repos,pull_requests`); + Tool Search enabled; + devdigest. GitHub MCP configured
read-only (`GITHUB_READ_ONLY=1` for the local server, or the `X-MCP-Readonly: true` header for the remote one).
Numbers are recorded by the user in the demo; the doc gives the exact commands/config.

### Notes from the builder check
- Client timeouts: Inspector's default request timeout is short (10s, raise it / enable "reset on progress"
  in its Configuration panel — documented in README); Claude Code's is set via `MCP_TOOL_TIMEOUT` if needed.
  The timeout path of run_agent_on_pr + the running-run path of get_findings make a slow run still usable.
- `GET /repos/:id/pulls` syncs PRs from GitHub (cache write, can be slow). Acceptable behind `readOnlyHint`
  (it does not change anything the user owns); resolve the repo list once per call, no extra polling.
- The API does not refuse disabled agents; the MCP enforces "enabled" itself.
- `mcp/vitest.config.ts` needs the same `@devdigest/shared` alias as `reviewer-core/vitest.config.ts`.
- `docs/superpowers/specs/` does not exist yet; it is created for this design doc.

### Left to the builder
Exact description wording; module split inside src/; poll backoff; whether to emit progress notifications.

## Verification
1. `cd mcp && npm i && npm run typecheck && npm test`.
2. `./scripts/dev.sh`, then `npm run inspect`: 5 tools, schemas, readOnly hints; call list_agents and
   run_agent_on_pr on a seeded PR; call with bad agent/PR and read the hints.
3. `claude mcp add devdigest …`, ask the target prompt, confirm the 3-call chain and real findings.
4. Fill docs/context-measurements.md.

## Update 2026-12-05 — after comparing with the upstream reference

Compared with `upstream/lesson-4-lab/mcp-finish` (`687edb5`). Adopted: package folder `mcp-server/`;
tool names prefixed `devdigest_`; `limit`/`offset` paging of findings (default 10); run timeout 120 s with
`MCP_TOOL_TIMEOUT=150000` in a committed project `.mcp.json` (devdigest only, no secrets; GitHub MCP lives
in `~/.claude.json`); `ENABLE_TOOL_SEARCH` in `.claude/settings.json`; `scripts/call.mjs` CLI harness.
Everything else above stands. Details: `docs/plans/devdigest-mcp.md` ("Context found", M3).
