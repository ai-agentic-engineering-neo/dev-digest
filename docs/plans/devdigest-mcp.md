# Development Plan: M4 devdigest-mcp (local stdio MCP server)

- Specs: [mcp](../../mcp-server/specs/M4-mcp-server.md) — **not yet on disk**: the planner guard (`.claude/agents/hooks/guard.mjs:52`, `SPEC_FILE`) allows specs only in `server|client|reviewer-core|e2e`, so the full spec text and the specs index are in [Appendix A](#appendix-a--mcpspecsm4-mcp-servermd-verbatim) and [Appendix B](#appendix-b--mcpspecsreadmemd-verbatim). Step S0 writes them verbatim; Appendix A is the source of truth until then.
- Design (approved, source of truth for scope and decisions): [docs/superpowers/specs/2026-12-05-devdigest-mcp-design.md](../superpowers/specs/2026-12-05-devdigest-mcp-design.md)
- Packages: mcp-server (new); repo wiring in root `AGENTS.md`, `docs/`, `TESTING.md`; `.github/` and `.claude/` and root `.mcp.json` by the main session (M1, M2, M3)
- Status: draft

## Goal and definition of done

A new npm package `mcp-server/` provides `devdigest-mcp`, a stdio MCP server started by
its own command. It is a thin HTTP client over the running local API at
`http://127.0.0.1:3001` (approach A), parses every API response with the
`@devdigest/shared` Zod contracts, holds no LLM key and no DB access, and writes
nothing to stdout but MCP frames. It exposes five tools — `devdigest_list_agents`,
`devdigest_run_agent_on_pr` (the only write tool), `devdigest_get_findings`, `devdigest_get_conventions`,
`devdigest_get_blast_radius` (honest stub, final schema) — following the four course
principles: result not operation, flat primitive args, compact structured
response, errors that name the next step. No server API changes.

- [ ] MCP Inspector lists exactly 5 tools with their input and output schemas; `readOnlyHint: true` on `devdigest_list_agents`, `devdigest_get_findings`, `devdigest_get_conventions`, `devdigest_get_blast_radius`; `devdigest_run_agent_on_pr` has `readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true`.
- [ ] `devdigest-mcp` starts with its own command (bin, `npm link` → `devdigest-mcp`), from any working directory, independent of `scripts/dev.sh`; initialize returns `serverInfo.name = "devdigest"` and the `instructions` text.
- [ ] Claude Code, asked "review PR #3 with Security Reviewer, any critical findings?", completes `devdigest_list_agents → devdigest_run_agent_on_pr → devdigest_get_findings` and answers from real DevDigest findings (every finding in a tool response comes from the API).
- [ ] Unknown agent / PR / repo responses are `isError` and list valid values or say how to get them (call `devdigest_list_agents`; imported repos; known PR numbers); API down → names `./scripts/dev.sh`.
- [ ] `mcp-server/docs/context-measurements.md` holds the `/context` table (baseline, + full GitHub MCP, + limited toolsets, + Tool Search, + devdigest) with the exact config used; numbers are filled by the user during the demo.
- [ ] GitHub MCP is configured read-only during the demo (documented config in the same doc).
- [ ] `cd mcp-server && npm run typecheck && npm test` pass locally and in the new `mcp-server.yml` workflow; no real API, LLM or GitHub call in tests.
- [ ] Repo wiring done: root `AGENTS.md` row, `mcp-server/AGENTS.md` + `CLAUDE.md` symlink, `docs/architecture.md` and `docs/README.md` mention `mcp-server/`, `TESTING.md` suite row, `.github/workflows/mcp-server.yml`.

## Context found

API routes the MCP consumes (all exist; no change):
- `GET /agents` → `z.array(Agent)` — `server/src/modules/agents/routes.ts:90`; `Agent` — `server/src/vendor/shared/contracts/knowledge.ts:296` (has `system_prompt`, `output_schema` — must not be returned by the tool).
- `GET /repos` → `z.array(Repo)` — `server/src/modules/repos/routes.ts:44`; `Repo` (`full_name`) — `contracts/platform.ts:142`.
- `GET /repos/:id/pulls` → `z.array(PrMeta)` — `server/src/modules/pulls/routes.ts:28`; `PrMeta.id` is `nullish` — `contracts/platform.ts:187-209`. The route first syncs PRs from GitHub (best effort, logs and serves stored rows on failure) and backfills diff stats — `server/src/modules/pulls/service.ts:48-89`: can be slow.
- `POST /pulls/:id/review` body `RunRequest {agentId?, all?}` → `ReviewRunResponse {pr_id, runs[{run_id, agent_id, agent_name}], reviews: []}` — `server/src/modules/reviews/routes.ts:55-75`, `contracts/review-api.ts:45-57`, `contracts/platform.ts:326`. Per-route rate limit 10/min — `routes.ts:59`. Fire-and-forget: returns at once, run executes in background — `server/src/modules/reviews/service.ts:153-161`. Reuses an in-flight run for the same PR+agent — `service.ts:133-139`. Does **not** check `enabled` for a single `agentId` — `service.ts:43-53` (the MCP enforces it).
- `GET /pulls/:id/runs` → `z.array(RunSummary)` newest first — `routes.ts:116-123`; `RunSummary.status` is `string | null` (`running|done|failed|cancelled`), `error` — `contracts/trace.ts:126-148`.
- `GET /pulls/:id/reviews` → `z.array(ReviewRecord)` — `routes.ts:148-155`; `ReviewRecord {run_id, agent_id, agent_name, kind, verdict, score, created_at, findings: FindingRecord[]}` — `contracts/review-api.ts:15-38`; `FindingRecord.dismissed_at` — `:18`.
- Review + findings + run `done` are saved in one transaction — `server/src/modules/reviews/run-executor.ts:359-385`, so a `done` run always has its review.
- `GET /repos/:id/conventions` → `ConventionList {candidates[], sample_count, last_scan_at}` — `server/src/modules/conventions/routes.ts:28-35`, `contracts/knowledge.ts:205-232` (`status: pending|accepted|rejected`, `evidence_snippet` must not be returned).
- Error envelope `ApiErrorBody {error:{code,message,details?}}` — `contracts/platform.ts:333-340`.
- `Severity`, `FindingCategory`, `Verdict` — `contracts/findings.ts:11,14,26`; `Finding` fields — `:47-62`.
- Global API rate limit 120 req/min (per IP, shared with the web app on the same host) — `server/src/app.ts:102`. 2 s polling = 30/min.
- Tenancy needs no header: `getContext` resolves the default workspace — `server/src/modules/_shared/context.ts:14`. API binds 127.0.0.1 by default and warns otherwise — `server/src/server.ts:59-61`.
- Shared contracts import only `zod` (11 files, `import { z } from 'zod'`), no other package — safe to load at runtime in the MCP process.
- Seed: agents `General Reviewer`, `Security Reviewer`, `Performance Reviewer`, `Test Quality Reviewer`, `API Contract Reviewer` — `server/src/db/seed.ts:238-282`; seeded repo `acme/payments-api` has PRs #482–#484 only (`seed.ts:140,160,552`). "PR #3" in the demo is a PR of a user-imported repo.

Package template to copy:
- `reviewer-core/tsconfig.json` (paths `@devdigest/shared` → `../server/src/vendor/shared/index.ts`, `@devdigest/shared/*`, and `zod` → `./node_modules/zod` so contract types use this package's zod), `reviewer-core/tsconfig.test.json`, `reviewer-core/vitest.config.ts` (alias `@devdigest/shared`), `reviewer-core/package.json`, `.github/workflows/reviewer-core.yml`, `reviewer-core/AGENTS.md`, `reviewer-core/CLAUDE.md -> AGENTS.md` symlink, `reviewer-core/{docs,specs}/README.md`, `server/specs/_template.md`.

MCP SDK verified (local npx cache, `@modelcontextprotocol/sdk@1.30.0`; npm `latest` = 1.32.2, `peerDependencies.zod = "^3.25 || ^4.0"`):
- `McpServer.registerTool(name, { title?, description?, inputSchema?, outputSchema?, annotations?, _meta? }, cb)`; `inputSchema`/`outputSchema` accept a Zod raw shape or a schema, Zod 3 (`zod/v3`) or Zod 4 — `dist/esm/server/mcp.d.ts:150-157`, `server/zod-compat.d.ts:3-5`. `tool()` is deprecated.
- A tool with `outputSchema` must return `structuredContent` unless `isError: true` (then validation is skipped) — `dist/esm/server/mcp.js:186-197`. **Consequence:** every non-error result (timeout "running", "still running", empty conventions) must carry valid `structuredContent`.
- Server option `instructions?: string` — `dist/esm/server/index.d.ts:13-15`; `McpServer(serverInfo, options)` passes it through.
- `ToolAnnotations.readOnlyHint|destructiveHint|idempotentHint|openWorldHint` — `dist/esm/types.d.ts:2363-2366`.
- `InMemoryTransport.createLinkedPair()` — `dist/esm/inMemory.d.ts:19`.
- Handler `extra` has `signal: AbortSignal`, `sendNotification`, `_meta?.progressToken` — `dist/esm/shared/protocol.d.ts:177,207`.
- Re-verify these on the installed version in S1 (the plan pins `^1.32.2`).

Other versions verified on npm (2026-12-05): `zod@3.25.76` (same as server/client), `tsx@4.23.15`, `vitest@2.1.9`, `typescript@5.9.3`, `@types/node@22.20.7`. `@modelcontextprotocol/inspector` latest is `2.18.0` (published today) with `engines.node: ^22.23.4 || ^24.22.1 || >=26.12.1`; local Node is `v24.15.0`, which it excludes. `0.22.0` needs `>=22.7.5` → the plan pins `@modelcontextprotocol/inspector@0.22.0`.

INSIGHTS that shape this plan:
- `reviewer-core/INSIGHTS.md` 2026-11-26 (Codebase Patterns): tests never import from `server/`, mocks included → MCP tests use local fakes, no `server/src/adapters/mocks.ts`.
- `server/INSIGHTS.md` 2026-11-27: `buildApp` runs the stale-run reaper; a server restart turns `running` runs into `failed` with no error → `devdigest_run_agent_on_pr` must handle `failed` with `error: null` (message "no error text recorded").
- `reviewer-core/INSIGHTS.md` 2026-11-22: a zero-finding review always scores 100 → the text summary must not call a 100 score "clean"; it reports counts.

Docs vs design vs code disagreements (plan follows the resolution on the right):
- Run timeout: design said 300 s / 240 s → **120 s** (`DEVDIGEST_RUN_TIMEOUT_S`, env-overridable), with `MCP_TOOL_TIMEOUT=150000` set in the project `.mcp.json` so Claude Code never cuts the call first (as in the upstream reference, see below).

Upstream reference solution (`upstream/lesson-4-lab/mcp-finish`, commit `687edb5`, `mcp-server/`) was compared with this plan on 2026-12-05. Adopted from it: package folder `mcp-server/` (eases a later merge with upstream), tool names prefixed `devdigest_` (no clash with GitHub MCP tools under Tool Search), `limit`/`offset` paging of findings, 120 s run timeout + `MCP_TOOL_TIMEOUT=150000` in a committed project `.mcp.json`, `ENABLE_TOOL_SEARCH` in `.claude/settings.json` (closes A8), a `scripts/call.mjs` CLI harness. Kept from this plan where the reference differs: server `instructions` (the reference has none; the lab requires them), `outputSchema` + `structuredContent`, `safeParse` of API responses, latest review per agent in `devdigest_get_findings`, accepted-only conventions, the enabled-agent check, vitest tests. Not adopted: `response_format: concise|detailed` (an extra schema without value). Package manager stays npm (reference uses pnpm). The reference's later blast-radius commit `64231e1` is the homework and is deliberately not used.
- Launch: design says `claude mcp add devdigest -- npx tsx <abs>/mcp-server/src/index.ts`. tsx finds `tsconfig.json` from the **cwd**, not from the script, so the `@devdigest/shared` alias fails when Claude Code starts it in another project folder. → a bin wrapper `mcp-server/bin/devdigest-mcp.mjs` registers tsx with the absolute `mcp-server/tsconfig.json` (`register({ tsconfig })` from `tsx/esm/api`, option verified in `tsx@4.23.15` `dist/esm/api/index.d.mts:9,14`). Hence `tsx` is a runtime **dependency**, not a devDependency.
- Inspector: design `npx @modelcontextprotocol/inspector tsx src/index.ts` → `npx -y @modelcontextprotocol/inspector@0.22.0 node bin/devdigest-mcp.mjs` (engines, above).
- `devdigest_get_findings` "still running" is a non-error result, so its `structuredContent` needs a place for it → optional `pending_run: { run_id, status }` in the output schema (SDK rule above). Not a scope change.
- Runtime `zod` of the contracts: files under `server/src/vendor/shared` resolve `zod` from `server/node_modules` at runtime (Node resolution by file location). Locally that exists because the API must run (`dev.sh` installs it). In vitest the plan aliases `zod` to `mcp-server/node_modules/zod`. See Assumptions.

## Affected packages and modules

| Package | Module / route / page | New or changed | Spec |
|---|---|---|---|
| mcp | whole package `mcp-server/` (bin, src, test, docs, specs, AGENTS.md, CLAUDE.md symlink, INSIGHTS.md, README.md) | new | mcp |
| root | `AGENTS.md` (table row, read-when line, stack line) | changed | mcp (Changes) |
| docs | `docs/architecture.md` (dependency diagram + rule + ownership row), `docs/README.md` (per-package row) | changed | mcp (Changes) |
| root | `TESTING.md` (suite map row) | changed | mcp (Changes) |
| CI | `.github/workflows/mcp-server.yml` | new — **main session** | mcp (Changes) |
| tooling | `.claude/skills/pr-self-review/routing.json`, `.claude/agents/hooks/guard.mjs` | changed — **main session**, optional | — |
| server | none (no route, contract, table, env change) | — | — |

## Constraints applied

- **No API change** — design non-goals. Every route consumed exists (above). The "enabled agent" rule the API lacks is enforced in the MCP (`resolve.ts`), not added to the server.
- **One Zod schema per contract** — root `AGENTS.md` / `zod` skill — API responses are parsed with the shared contracts (`z.array(Agent)`, `ConventionList`, …), never a hand-written response type. The tools' own input/output schemas are MCP-facing compact projections, not API contracts; they are built with this package's `zod` and derive enum values from the contracts (`z.enum(Severity.options)`, `z.enum(Verdict.options)`, `z.enum(FindingCategory.options)`) so no value list is duplicated. Contract schemas are never passed to `registerTool` directly: at runtime they may come from the server's zod instance, and SDK JSON-Schema conversion must see one instance.
- **Parse once at the edge** — `zod` skill — `api-client.ts` parses every response (`safeParse`; failure → ToolError "unexpected API response, is the API at the same version?"); tool code trusts the parsed types.
- **Contracts are read-only here** — root `AGENTS.md` (`*/src/vendor/**`) — the MCP adds nothing to `@devdigest/shared`; both copies stay untouched (`diff -r` unchanged).
- **onion-architecture does not apply as a rule set** — its rings, `deps:validate` and dependency-cruiser config cover `server/src/**` and `reviewer-core/src/**` only, and this package has no domain, persistence or ports with second implementations. Applying modules/ports/services to five HTTP-forwarding tools would be the over-building the skill itself forbids. Kept from it, as plain design: SDK and transport only in `index.ts`/`server.ts`; tools receive an injected `ApiClient` and clock (`sleep`, `now`) so tests use fakes; `process.env` read only in `config.ts`; pure selection/formatting rules in `select.ts` with plain unit tests.
- **Untrusted content** — root `AGENTS.md`, `security` skill — findings, PR titles, agent descriptions and convention rules originate from PR/repo content or LLM output. The MCP builds no prompt, so `wrapUntrusted` does not apply (it lives in reviewer-core for prompts); instead: no keyword denylists; values are returned as JSON data fields; strings are length-capped (`MAX_TEXT_CHARS = 800` for `rationale`/`suggestion`/`description`, `MAX_TITLE_CHARS = 200`) to bound context; no user-supplied string is ever interpolated into a URL — `repo`, `agent`, `run_id` are matched against API lists, and only API-returned UUIDs go into paths (`encodeURIComponent` anyway).
- **Powers = the local API's** — design anti-goals, `security` skill — no keys, no DB, no `server/` import other than contracts; `DEVDIGEST_API_URL` must be `http:`/`https:` with a loopback host (`127.0.0.1`, `localhost`, `::1`); any other host → the process exits at start with a stderr message. Keeps the "local-first" boundary even if the env is misconfigured.
- **stdout reserved for frames** — design anti-goals — no `console.log`/`process.stdout.write` in `src/`; `log()` helper writes to `process.stderr`; the bin wrapper prints nothing. Checked by grep (S12) and by the stdio smoke test (S11).
- **Flat primitive args** — design principle 2 — `repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/)` (anchored, no nested quantifier → linear), `pr: z.number().int().positive()`, `agent: z.string().min(1).max(200)`, `run_id: z.string().uuid().optional()`, `severity: z.enum(Severity.options).optional()`, `category: z.string().max(100).optional()`. No nested objects.
- **Result, not operation** — principle 1 — `devdigest_run_agent_on_pr` starts, polls and fetches the review in one call; it is the only tool that writes.
- **Errors lead on** — principle 4 — a single `ToolError(message, next)` → `{ isError: true, content: [{ type: 'text', text: "<message> Next: <next>" }] }`.
- **Compact response** — principle 3 — `structuredContent` per declared `outputSchema`; `content[0].text` = one summary line + `\n` + compact `JSON.stringify(structuredContent)` (MCP spec backward-compat advice: clients that read only `content` — Claude Code may — still see the real findings). Never `system_prompt`, `output_schema`, `evidence_snippet`, diffs, traces.
- **Tests typological, hermetic** — `TESTING.md` — one happy path + the edge that matters per tool; `fetch` injected as a fake, `InMemoryTransport` for listing; no real API, LLM or GitHub.
- **New alias dependency → workflow `paths:`** — root `AGENTS.md`, `docs/architecture.md:40` — `mcp-server.yml` filters on `mcp-server/**`, `server/src/vendor/shared/**`, `.github/workflows/mcp-server.yml`.
- **No workspace; own package manager** — root `AGENTS.md` — npm with `package-lock.json`, commands run from `mcp-server/`.
- **CLAUDE.md is a symlink** — root `AGENTS.md` — `mcp-server/CLAUDE.md -> AGENTS.md` created with `ln -s`, never a copy.
- **Agent guards** — `.claude/agents/hooks/guard.mjs` — the implementer may write `mcp-server/**`, root `AGENTS.md`, `docs/architecture.md`, `docs/README.md`, `TESTING.md`; it may not write `.github/` or `.claude/` → M1/M2/M3 are main-session steps. The `test-writer` and `doc-writer` roles have no `mcp-server/` paths in their allow-lists, so tests and the package README are written by the implementer in this plan.

## Assumptions

- **A1. API running.** The tools need `./scripts/dev.sh` (API on 127.0.0.1:3001). Unreachable → the documented error. Tests never need it.
- **A2. Seeded agents.** `GET /agents` returns the five seeded reviewers, `Security Reviewer` enabled.
- **A3. PR rows synced.** The demo PR (#3 of a user-imported repo) is listed by `GET /repos/:id/pulls` with a non-null `id`; a GitHub token is configured in DevDigest Settings so the list sync works. If `id` is null the tool says to open the PR in the web app.
- **A4. LLM key configured in DevDigest** (Settings) for the chosen agent's provider; the MCP never sees it. A run that fails for a key reason surfaces the run's `error`.
- **A5. MCP SDK v1.x works with Zod 3.** Verified: `peerDependencies.zod "^3.25 || ^4.0"`, `zod-compat` accepts `zod/v3` schemas. The package uses `zod@^3.25.76` (has the `zod/v3` subpath). S1 re-checks with a typecheck over a minimal `registerTool`.
- **A6. Claude Code tool timeout.** Claude Code reads `MCP_TOOL_TIMEOUT` (ms) for tool calls; the project `.mcp.json` sets `MCP_TOOL_TIMEOUT=150000` in the server's `env` (upstream reference does the same), above the 120 s run timeout. If a demo shows Claude Code ignoring it there, launch with `MCP_TOOL_TIMEOUT=150000 claude`. The timeout path (`status: "running"` + `devdigest_get_findings` with `run_id`) keeps a slow run usable either way. Inspector 0.22.0 defaults to a 10 s request timeout with "reset timeout on progress" on and a 60 s max total → the README tells the user to raise "Request Timeout" and "Maximum Total Timeout" in its Configuration panel; the tool emits progress notifications when given a `progressToken`.
- **A7. Runtime zod for contracts.** At runtime the contract files resolve `zod` from `server/node_modules` (present whenever the API can run). Parsing works across zod instances (same 3.25.76; only `.safeParse` is called on contract schemas). The stdio smoke test self-skips when `../server/node_modules/zod` is absent (CI), like `*.it.test.ts` self-skips without Docker.
- **A8. Tool Search setting — resolved.** `"env": { "ENABLE_TOOL_SEARCH": "true" }` in `.claude/settings.json` (as in the upstream reference); added in M3. For the "without Tool Search" `/context` rows it is turned off by launching with `ENABLE_TOOL_SEARCH=false claude`.
- **A10. Secrets out of the project `.mcp.json`.** Before M3 un-ignores `.mcp.json`, the user moves the GitHub MCP entry (with its token) out of it into `~/.claude.json` (`claude mcp add-json github-ro …` with `${GITHUB_PERSONAL_ACCESS_TOKEN}`). The committed `.mcp.json` holds only `devdigest`, no secret.
- **A9. GitHub MCP read-only.** Local server: `GITHUB_READ_ONLY=1` (+ `GITHUB_TOOLSETS=repos,pull_requests` for the limited row); remote: headers `X-MCP-Readonly: true` and `X-MCP-Toolsets: repos,pull_requests`. Confirmed against the github-mcp-server README at demo time.

## Dependencies

npm (in `mcp-server/package.json`; versions verified on npm 2026-12-05, S1 installs and records the resolved ones):

| Package | Range | Kind | Why |
|---|---|---|---|
| `@modelcontextprotocol/sdk` | `^1.32.2` | dependency | `McpServer`, `StdioServerTransport`, `Client`, `InMemoryTransport` |
| `zod` | `^3.25.76` | dependency | tool schemas; same as server/client |
| `tsx` | `^4.23.15` | dependency | bin runs TS source (`tsx/esm/api` `register({ tsconfig })`); runtime, so not dev |
| `typescript` | `^5.9.3` | dev | typecheck |
| `vitest` | `^2.1.9` | dev | tests |
| `@types/node` | `^22.10.0` | dev | `fetch`, `child_process` types |
| `@modelcontextprotocol/inspector` | `0.22.0` | none (run via `npx -y`) | `npm run inspect`; 2.x excludes local Node 24.15 |

Aliases:
- `mcp-server/tsconfig.json` `paths`: `@devdigest/shared` → `../server/src/vendor/shared/index.ts`, `@devdigest/shared/*` → `../server/src/vendor/shared/*`, `zod` → `./node_modules/zod`, `zod/*` → `./node_modules/zod/*` (copy of `reviewer-core/tsconfig.json`).
- `mcp-server/vitest.config.ts` `resolve.alias`: `@devdigest/shared` → `path.resolve(__dirname, '../server/src/vendor/shared')` (as `reviewer-core/vitest.config.ts`) **plus** `zod` → `path.resolve(__dirname, 'node_modules/zod')` so contract files resolve this package's zod in CI where `server/node_modules` is not installed.
- `.github/workflows/mcp-server.yml` `paths:` includes `server/src/vendor/shared/**`.

Existing API routes used: see "API changes".

## API changes

**None.** No route, contract, table, migration or env var changes in `server/`, `client/` or `reviewer-core/`. Routes consumed (base `DEVDIGEST_API_URL`, JSON):

| Route | Request | Response contract (`@devdigest/shared`) | Used by |
|---|---|---|---|
| `GET /agents` | — | `z.array(Agent)` | `devdigest_list_agents`, agent resolution |
| `GET /repos` | — | `z.array(Repo)` | repo resolution (`full_name`, case-insensitive) |
| `GET /repos/:id/pulls` | `:id` = repo UUID from `/repos` | `z.array(PrMeta)` | PR resolution (`number` → `id`) |
| `POST /pulls/:id/review` | body `RunRequest` = `{ agentId }` | `ReviewRunResponse` | `devdigest_run_agent_on_pr` (only write) |
| `GET /pulls/:id/runs` | — | `z.array(RunSummary)` | polling; `devdigest_get_findings` run lookup |
| `GET /pulls/:id/reviews` | — | `z.array(ReviewRecord)` | `devdigest_run_agent_on_pr` result, `devdigest_get_findings` |
| `GET /repos/:id/conventions` | — | `ConventionList` | `devdigest_get_conventions` |
| any route, non-2xx | — | `ApiErrorBody` | error mapping |

Rate limits to respect: `POST /pulls/:id/review` 10/min; global 120/min per IP. A 429 is mapped to "DevDigest API rate limit hit. Next: wait a minute and retry." Polling sends one request per 2 s.

## Steps

### S0. Write the package spec and specs index
- Package / layer: mcp / specs
- Files: `mcp-server/specs/M4-mcp-server.md` (new, = Appendix A verbatim), `mcp-server/specs/README.md` (new, = Appendix B verbatim), `mcp-server/specs/_template.md` (new, copy of `server/specs/_template.md` with the title line `# M<n> — <feature name> (mcp)` and "Changes" bullets reworded for tools: tools, routes consumed, contracts used, env vars)
- Do: create the three files; status `draft`. Do not change the spec's criteria.
- Skills: — (docs)
- Depends on: —
- Check: `ls mcp-server/specs` shows the three files; `grep -c "^- \[ \]" mcp-server/specs/M4-mcp-server.md` ≥ 8.

### S1. Package skeleton, dependencies, aliases
- Package / layer: mcp / tooling
- Files: `mcp-server/package.json`, `mcp-server/package-lock.json` (generated), `mcp-server/tsconfig.json`, `mcp-server/tsconfig.test.json`, `mcp-server/vitest.config.ts`, `mcp-server/.gitignore` (`node_modules/`), `mcp-server/src/index.ts` (temporary placeholder exporting nothing, replaced in S10)
- Do:
  - `package.json`: `"name": "devdigest-mcp"`, `"version": "0.1.0"`, `"private": true`, `"type": "module"`, `"license": "MIT"`, `"engines": { "node": ">=22" }`, `"bin": { "devdigest-mcp": "bin/devdigest-mcp.mjs" }`, scripts `start: "node bin/devdigest-mcp.mjs"`, `typecheck: "tsc --noEmit -p tsconfig.json && tsc --noEmit -p tsconfig.test.json"`, `test: "vitest run"`, `inspect: "npx -y @modelcontextprotocol/inspector@0.22.0 node bin/devdigest-mcp.mjs"`, `call: "node scripts/call.mjs"`. Dependencies per the table; install with `npm install <pkg>@<range>` from `mcp-server/` so the lockfile is created.
  - `tsconfig.json`: copy of `reviewer-core/tsconfig.json` (same strict flags, `noEmit`, `types: ["node"]`, `lib: ["ES2022"]`, paths above), `include: ["src/**/*.ts"]`. `tsconfig.test.json`: extends it, includes `src/**/*.ts`, `test/**/*.ts`.
  - `vitest.config.ts`: as reviewer-core plus the `zod` alias; `include: ['test/**/*.test.ts']`, `environment: 'node'`.
  - Re-verify A5 on the installed SDK: `node_modules/@modelcontextprotocol/sdk/dist/esm/server/mcp.d.ts` still has `registerTool(name, {inputSchema, outputSchema, annotations}, cb)`; record the installed version in the report.
- Skills: typescript-expert
- Depends on: S0
- Check: `cd mcp-server && npm run typecheck` (passes on the placeholder) · `npm ls @modelcontextprotocol/sdk zod tsx` shows one zod `3.25.x` deduped under the SDK.

### S2. Config and constants
- Package / layer: mcp / config
- Files: `mcp-server/src/config.ts` (new), `mcp-server/src/constants.ts` (new), `mcp-server/test/config.test.ts` (new)
- Do:
  - `constants.ts`: `SERVER_NAME = 'devdigest'`, `SERVER_VERSION = '0.1.0'` (JSDoc: keep equal to `package.json`), `SERVER_INSTRUCTIONS` = the design's sentence verbatim ("DevDigest is the local AI pull-request reviewer. Use its tools to list the configured reviewer agents, run a DevDigest review on a GitHub PR and read its findings, or get a repository's accepted coding conventions."), `DEFAULT_API_URL = 'http://127.0.0.1:3001'`, `DEFAULT_RUN_TIMEOUT_S = 120`, `POLL_INTERVAL_MS = 2000`, `REQUEST_TIMEOUT_MS = 30000`, `MAX_TEXT_CHARS = 800`, `MAX_TITLE_CHARS = 200`, `LIST_PREVIEW = 10` (how many valid values an error lists), `LOOPBACK_HOSTS = ['127.0.0.1', 'localhost', '[::1]', '::1']`. JSDoc on each.
  - `config.ts`: `export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config` with a Zod schema over the env: `DEVDIGEST_API_URL` (URL, protocol `http:`/`https:`, hostname in `LOOPBACK_HOSTS`; trailing `/` stripped) and `DEVDIGEST_RUN_TIMEOUT_S` (`z.coerce.number().int().min(10).max(3600)`, default 120). Returns `{ apiUrl, runTimeoutMs, pollIntervalMs, requestTimeoutMs }`. On invalid env throws `Error` with a message naming the variable. The only `process.env` reader in `src/`.
  - Test: defaults; `DEVDIGEST_API_URL=http://example.com:3001` throws naming the variable.
- Skills: typescript-expert, zod, security
- Depends on: S1
- Check: `cd mcp-server && npx vitest run config && npm run typecheck`

### S3. Errors and logging helpers
- Package / layer: mcp / core
- Files: `mcp-server/src/errors.ts` (new), `mcp-server/src/log.ts` (new)
- Do:
  - `errors.ts`: `class ToolError extends Error { constructor(message: string, readonly next: string) }`; `toolErrorResult(err: ToolError): CallToolResult` → `{ isError: true, content: [{ type: 'text', text: \`${message} Next: ${next}\` }] }`; `toToolResult(err: unknown)` → ToolError as above, anything else → `isError` "Unexpected error in devdigest-mcp: <message>. Next: check the devdigest-mcp stderr log." (no stack in the result). Message builders used by S4/S5: `apiUnreachable(url)`, `unknownRepo(input, imported: string[])`, `unknownPr(n, repo, known: {number,title}[])`, `prNotStored(n, repo)`, `unknownAgent(input, names: string[])`, `disabledAgent(name)`, `apiError(status, code, message)`, `rateLimited()`, `badResponse(route)` — exact wording from the spec's Behaviour §Errors; lists capped at `LIST_PREVIEW` with "… and N more".
  - `log.ts`: `log(level, msg, data?)` writes one line to `process.stderr`. Nothing writes to stdout.
- Skills: typescript-expert
- Depends on: S2
- Check: `cd mcp-server && npm run typecheck` (covered by tests in S4–S9)

### S4. API client
- Package / layer: mcp / adapter (HTTP)
- Files: `mcp-server/src/api-client.ts` (new), `mcp-server/test/fake-api.ts` (new test helper), `mcp-server/test/api-client.test.ts` (new)
- Do:
  - `createApiClient({ baseUrl, fetch = globalThis.fetch, requestTimeoutMs })` returns an `ApiClient` with one method per route in the API-changes table: `listAgents()`, `listRepos()`, `listPulls(repoId)`, `startReview(prId, agentId)`, `listRuns(prId)`, `listReviews(prId)`, `listConventions(repoId)`. Each builds the URL with `encodeURIComponent` for ids, sends `accept: application/json` (POST: `content-type: application/json`, body `JSON.stringify({ agentId })`), uses `AbortSignal.timeout(requestTimeoutMs)`, and parses the body with the matching shared contract (`z.array(Agent)` etc. — build the `z.array` with the contract's own `.array()` method, e.g. `Agent.array()`, so no second zod instance mixes in).
  - Errors: a rejected fetch (`TypeError`, `cause.code` `ECONNREFUSED`/`ENOTFOUND`/`ECONNRESET`, or `AbortError`/`TimeoutError`) → `ToolError(apiUnreachable(baseUrl))` ("DevDigest API is not reachable at <url>." / "Start it with ./scripts/dev.sh from the repo root."); timeout gets "did not answer within 30 s" wording with the same next step. Non-2xx: `ApiErrorBody.safeParse(json)` → `ToolError(apiError(...))`; 429 → `rateLimited()`. 2xx with a body that fails the contract → `ToolError(badResponse(route))`.
  - `test/fake-api.ts`: `fakeFetch(routes: Record<string, (req) => { status, body }>)` keyed by `"GET /repos"`-style strings with `:id` patterns; records calls; unhandled route → 500 with an `ApiErrorBody`. Fixture builders `agent()`, `repo()`, `pr()`, `run()`, `review()`, `finding()` that produce objects valid against the contracts.
  - Tests: happy — `listAgents` parses a fixture; edge — fetch rejecting with `ECONNREFUSED` → ToolError whose text contains `./scripts/dev.sh`; edge — 404 with `ApiErrorBody` → text contains the code and message.
- Skills: typescript-expert, zod, security
- Depends on: S3
- Check: `cd mcp-server && npx vitest run api-client && npm run typecheck`

### S5. Resolution (repo, PR, agent)
- Package / layer: mcp / core
- Files: `mcp-server/src/resolve.ts` (new), `mcp-server/test/resolve.test.ts` (new)
- Do:
  - `resolveRepo(api, input)`: `listRepos()`, match `full_name` case-insensitively; none → `ToolError(unknownRepo(input, fullNames))` ("Repo 'x/y' is not imported in DevDigest. Imported: a/b, c/d." / "Import it in the DevDigest web app, or use one of the imported repos.").
  - `resolvePr(api, repo, number)`: `listPulls(repo.id)`, match `number`; none → `unknownPr` listing `#n title` (titles capped at `MAX_TITLE_CHARS`) with next "Refresh the PR list in the DevDigest web app, or use a listed PR number."; found but `id` null → `prNotStored`.
  - `resolveAgent(api, input, { requireEnabled })`: `listAgents()`; match by `id` exactly, else `name` case-insensitive and trimmed; two agents with the same name → error listing their ids. None → `unknownAgent` ("No agent named 'X'. Available: General Reviewer, Security Reviewer, …" / "Call devdigest_list_agents and pass an exact name or id."). Disabled and `requireEnabled` → `disabledAgent` ("Agent 'X' is disabled." / "Enable it on the Agents page in DevDigest, or pick an enabled agent from devdigest_list_agents.").
  - Tests: unknown agent → text lists both fixture names and "devdigest_list_agents"; unknown PR → text lists `#1` and `#3`; case-insensitive repo match.
- Skills: typescript-expert, security
- Depends on: S4
- Check: `cd mcp-server && npx vitest run resolve`

### S6. Tool schemas and pure selection/formatting
- Package / layer: mcp / core
- Files: `mcp-server/src/schemas.ts` (new), `mcp-server/src/select.ts` (new), `mcp-server/test/select.test.ts` (new)
- Do:
  - `schemas.ts` (this package's `zod` only; enum values from contracts via `.options`): input raw shapes `RepoArg`, `PrArg`, `AgentArg`, `RunIdArg`, `SeverityArg`, `CategoryArg`, `LimitArg` (`z.number().int().min(1).max(50).default(10)`), `OffsetArg` (`z.number().int().min(0).default(0)`) (definitions in "Constraints applied"), each with `.describe()` text (e.g. `repo`: `GitHub repo as "owner/name", as imported in DevDigest`). Output schemas exactly as Appendix A §Tools:
    - `CompactFinding = { severity, category, title, file, start_line, end_line, rationale, suggestion?: string }`
    - `Counts = { CRITICAL, WARNING, SUGGESTION }` (ints)
    - `ReviewSummary = { run_id, agent, verdict: Verdict|null, score: int|null, counts, findings: CompactFinding[], total: int, next_offset: int|null }`
    - `ListAgentsOutput = { agents: [{ id, name, description, enabled, model }] }`
    - `RunAgentOutput = { run_id, repo, pr, agent, status: 'done'|'running', verdict|null, score|null, counts, findings, total, next_offset }`
    - `GetFindingsOutput = { repo, pr, reviews: ReviewSummary[], pending_run?: { run_id, status: 'running' } }`
    - `GetConventionsOutput = { repo, conventions: [{ category: string|null, rule, evidence_path, evidence_start_line: int|null }], last_scan_at: string|null }`
    - `BlastRadiusOutput = { repo, pr, affected: [{ file, symbol?: string, reason }] }` (final schema; stub never returns it)
  - `select.ts` (pure, no I/O, no clock):
    - `SEVERITY_RANK` from `Severity.options` order (CRITICAL→SUGGESTION).
    - `compactFinding(f: FindingRecord): CompactFinding` — drops `id`, `confidence`, `kind`, trifecta fields, evidence; caps `title` at `MAX_TITLE_CHARS`, `rationale`/`suggestion` at `MAX_TEXT_CHARS` with a trailing `…`; omits `suggestion` when null/undefined.
    - `summarizeReview(r: ReviewRecord, { severity?, limit, offset }): ReviewSummary` — paging applied last: `findings = sorted.slice(offset, offset + limit)`, `total` = sorted length, `next_offset = offset + limit < total ? offset + limit : null`; — excludes findings with `dismissed_at !== null`; `counts` over the non-dismissed findings (before the severity filter, so totals stay visible); `findings` filtered by `severity` if given and sorted by rank, then `file`, then `start_line`; `agent` = `agent_name ?? agent_id ?? 'unknown agent'`.
    - `latestReviewPerAgent(reviews: ReviewRecord[]): ReviewRecord[]` — only `kind === 'review'`; per `agent_id` (null grouped as one) keep the newest `created_at`; result sorted by agent name. (Same rule as `server/src/modules/pulls/domain.ts:49`; JSDoc names that twin.)
    - `pickReviews(reviews, { runId?, agentId? })` — runId → the review with that `run_id`; agentId → latest `kind:'review'` of that agent; else `latestReviewPerAgent`.
    - `summaryLine(...)` helpers per tool, e.g. `Security Reviewer on acme/api#3: request_changes, score 62 — 1 CRITICAL, 2 WARNING, 0 SUGGESTION.` (no "clean" wording, reviewer-core INSIGHTS 2026-11-22).
  - Tests: severity order + filter + dismissed excluded + counts unaffected by the filter; paging (`limit: 2` over 3 findings → 2 items, `next_offset: 2`; `offset: 2` → 1 item, `next_offset: null`); latest per agent keeps one review per agent and ignores `kind:'summary'`; `rationale` longer than 800 chars is capped.
- Skills: typescript-expert, zod
- Depends on: S1
- Check: `cd mcp-server && npx vitest run select && npm run typecheck`

### S7. Read tools: devdigest_list_agents, devdigest_get_conventions, devdigest_get_blast_radius
- Package / layer: mcp / tools
- Files: `mcp-server/src/tools/list-agents.ts`, `mcp-server/src/tools/get-conventions.ts`, `mcp-server/src/tools/get-blast-radius.ts`, `mcp-server/src/tools/types.ts` (new: `ToolDeps = { api: ApiClient; config: Config; sleep: (ms, signal?) => Promise<void>; now: () => number }`, and a `ToolDefinition` type `{ name, config: { title, description, inputSchema, outputSchema, annotations }, handler(args, extra) }`), `mcp-server/src/tools/result.ts` (new: `ok(summary, structured)` → `{ content: [{ type: 'text', text: summary + '\n' + JSON.stringify(structured) }], structuredContent: structured }`), `mcp-server/test/read-tools.test.ts` (new)
- Do: each file exports `xTool(deps): ToolDefinition`; handler wraps its body in `try/catch` → `toToolResult`.
  - `devdigest_list_agents`: description says when ("Call first when the user names a DevDigest reviewer agent, to get its exact name or id for devdigest_run_agent_on_pr / devdigest_get_findings."); no input; annotations `{ readOnlyHint: true, openWorldHint: false }`; maps `Agent` → `{ id, name, description (capped), enabled, model }`.
  - `devdigest_get_conventions`: input `{ repo, category? }`; `{ readOnlyHint: true, openWorldHint: false }`; `resolveRepo` → `listConventions` → keep `status === 'accepted'`, then `category` (case-insensitive) if given; empty → non-error, `conventions: []`, summary text "No accepted conventions for <repo>. Next: extract and accept them on the repo's Conventions page in DevDigest."
  - `devdigest_get_blast_radius`: input `{ repo, pr }`; `{ readOnlyHint: true, openWorldHint: false }`; outputSchema `BlastRadiusOutput`; always `toolErrorResult(new ToolError('devdigest_get_blast_radius is not implemented yet (planned in homework).', 'Use devdigest_get_findings for the review result.'))`. Description starts with "(Not implemented yet)".
  - Tests: `devdigest_get_conventions` returns only accepted ones (fixture: one accepted, one pending, one rejected) and the empty case is not `isError` and carries the hint; `devdigest_get_blast_radius` is `isError` and names `devdigest_get_findings`.
- Skills: typescript-expert, zod
- Depends on: S5, S6
- Check: `cd mcp-server && npx vitest run read-tools && npm run typecheck`

### S8. devdigest_get_findings
- Package / layer: mcp / tools
- Files: `mcp-server/src/tools/get-findings.ts` (new), `mcp-server/test/get-findings.test.ts` (new)
- Do: input `{ repo, pr, run_id?, agent?, severity?, limit?, offset? }`; annotations `{ readOnlyHint: true, openWorldHint: false }`; description: "Returns the verdict and findings of a finished DevDigest review of a PR. Use it to read an existing review or after devdigest_run_agent_on_pr timed out (pass its run_id)."
  - Flow: `resolveRepo` → `resolvePr` → if `agent` → `resolveAgent(requireEnabled: false)` → `listReviews(prId)` → `pickReviews`.
  - `run_id` given and no review with it: `listRuns(prId)`; status `running` → non-error, `reviews: []`, `pending_run: { run_id, status: 'running' }`, text "Run <id> is still running. Next: call devdigest_get_findings again in a few seconds."; `failed`/`cancelled` → isError with the run's `error` (or "no error text recorded") and next "Check the agent's model and API key in DevDigest Settings, then run again."; not found → isError listing up to `LIST_PREVIEW` recent run ids `id (agent, status)` with next "Pass one of these run_id values, or omit run_id for the latest reviews."
  - No reviews at all → non-error `reviews: []`, text "No DevDigest review for <repo>#<pr> yet. Next: call devdigest_run_agent_on_pr."
  - Output `{ repo: repo.full_name, pr, reviews: picked.map(r => summarizeReview(r, { severity, limit, offset })) }`. Summary text says "showing N of total" and, when `next_offset` is set, "Next: call again with offset <n> for more".
  - Tests: happy — two agents' reviews, default selection returns both, CRITICAL first; edge — `run_id` of a running run → not isError, `pending_run` set.
- Skills: typescript-expert, zod
- Depends on: S7
- Check: `cd mcp-server && npx vitest run get-findings`

### S9. devdigest_run_agent_on_pr
- Package / layer: mcp / tools
- Files: `mcp-server/src/tools/run-agent-on-pr.ts` (new), `mcp-server/test/run-agent-on-pr.test.ts` (new)
- Do: input `{ repo, pr, agent }`; annotations `{ readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true }`; description: "Runs a new DevDigest review of one PR with one reviewer agent and waits for the result (verdict and findings). Takes up to a few minutes and calls an LLM. To read an existing review use devdigest_get_findings instead."
  - Flow: `resolveRepo` → `resolvePr` → `resolveAgent(requireEnabled: true)` → `startReview(prId, agent.id)` → `run_id` = the run whose `agent_id === agent.id` (else `runs[0]`; none → `badResponse`) → poll: loop `listRuns(prId)` every `config.pollIntervalMs` via `deps.sleep(ms, extra.signal)` until that run's status ∈ `done|failed|cancelled` or `deps.now() - start >= config.runTimeoutMs`. Each iteration, if `extra._meta?.progressToken` is set, `extra.sendNotification({ method: 'notifications/progress', params: { progressToken, progress: elapsedSeconds, message: 'DevDigest review running…' } })` (best effort; a failed notification is logged to stderr, not thrown). `extra.signal` aborted → stop polling and return isError "Waiting was cancelled; the review keeps running in DevDigest. Next: call devdigest_get_findings with run_id <id>." (never cancels the run).
  - `done` → `listReviews(prId)`, review with that `run_id` → `summarizeReview(r, { limit: 10, offset: 0 })` → `{ run_id, repo, pr, agent: agent.name, status: 'done', verdict, score, counts, findings }`.
  - Timeout → non-error, `status: 'running'`, `verdict: null`, `score: null`, zero counts, `findings: []`, text "Review <run_id> is still running after <N> s. Next: call devdigest_get_findings with repo, pr and run_id <run_id> in a minute."
  - `failed`/`cancelled` → isError with the run's `error` or "no error text recorded (the API may have restarted)" and next "Check the agent's model and API key in DevDigest Settings, then run again."
  - Tests (fake fetch, `sleep` resolving immediately, `now` advanced by a counter): happy — start → `running` → `done` returns structured `verdict` and the CRITICAL finding first, and exactly one `POST /pulls/:id/review` with body `{ agentId }`; edge — unknown agent → isError listing names and "devdigest_list_agents", no POST sent; edge — clock passes the timeout → not isError, `status: 'running'`.
- Skills: typescript-expert, zod, security
- Depends on: S8
- Check: `cd mcp-server && npx vitest run run-agent-on-pr`

### S10. MCP server assembly and entry
- Package / layer: mcp / composition
- Files: `mcp-server/src/server.ts` (new), `mcp-server/src/index.ts` (replace placeholder), `mcp-server/bin/devdigest-mcp.mjs` (new, executable `chmod +x`), `mcp-server/test/server.test.ts` (new)
- Do:
  - `server.ts`: `export function createServer(deps: ToolDeps): McpServer` — `new McpServer({ name: SERVER_NAME, version: SERVER_VERSION }, { instructions: SERVER_INSTRUCTIONS })`, then `server.registerTool(def.name, def.config, def.handler)` for the five definitions in order devdigest_list_agents, devdigest_run_agent_on_pr, devdigest_get_findings, devdigest_get_conventions, devdigest_get_blast_radius. No transport here.
  - `index.ts`: `loadConfig()` (invalid → `log('error', …)` + `process.exit(1)`), `createApiClient`, real `sleep` (rejects on abort) and `now = Date.now`, `createServer`, `await server.connect(new StdioServerTransport())`, `log('info', 'devdigest-mcp ready, API ' + apiUrl)` to stderr. `process.on('uncaughtException'|'unhandledRejection')` → stderr log. No API call at startup (the server starts even when the API is down).
  - `bin/devdigest-mcp.mjs`: `#!/usr/bin/env node`; `import { register } from 'tsx/esm/api'`; `register({ tsconfig: fileURLToPath(new URL('../tsconfig.json', import.meta.url)) })`; `await import('../src/index.ts')`. Prints nothing.
  - `scripts/call.mjs` (CLI harness, as in the upstream reference): `node scripts/call.mjs <tool> '<json args>'` spawns `bin/devdigest-mcp.mjs` with the SDK `Client` + `StdioClientTransport`, calls the tool, prints `structuredContent` (or the error text) as pretty JSON to its own stdout and exits; no tool name → lists the tools. Used for quick manual checks without Inspector; not part of the server.
  - `server.test.ts`: `InMemoryTransport.createLinkedPair()`, `createServer(fakeDeps)`, `new Client({ name: 'test', version: '0' })`, connect both; `client.listTools()` → exactly the 5 names; `readOnlyHint === true` for the 4 read tools, `false` for `devdigest_run_agent_on_pr`; each has `inputSchema` and `outputSchema` of type `object`; `client.getInstructions()` equals `SERVER_INSTRUCTIONS`; one `callTool('devdigest_list_agents')` through the client returns `structuredContent.agents` (proves SDK output validation passes with Zod 3).
- Skills: typescript-expert, zod
- Depends on: S9
- Check: `cd mcp-server && npx vitest run server && npm run typecheck`

### S11. stdio smoke test (launch from any cwd, clean stdout)
- Package / layer: mcp / test
- Files: `mcp-server/test/stdio.test.ts` (new)
- Do: `describe.skipIf(!existsSync(<mcp>/../server/node_modules/zod))` (A7). Spawn `process.execPath` with `[<abs>/mcp-server/bin/devdigest-mcp.mjs]`, `cwd: os.tmpdir()`, env `DEVDIGEST_API_URL=http://127.0.0.1:9` (nothing listens; startup must not call the API). Write one newline-terminated JSON-RPC `initialize` request (`protocolVersion` = the SDK's `LATEST_PROTOCOL_VERSION`). Assert the first stdout line parses as JSON with `id: 1`, `result.serverInfo.name === 'devdigest'`, `result.instructions` set, and that stdout contains nothing but JSON lines; kill the child in `afterAll`. Timeout 20 s.
- Skills: typescript-expert, security
- Depends on: S10
- Check: `cd mcp-server && npx vitest run stdio` (runs locally where `server/node_modules` exists; reports skipped otherwise)

### S12. Package docs and agent files
- Package / layer: mcp / docs
- Files: `mcp-server/README.md`, `mcp-server/AGENTS.md`, `mcp-server/CLAUDE.md` (symlink: `cd mcp-server && ln -s AGENTS.md CLAUDE.md`), `mcp-server/INSIGHTS.md` (skeleton copied from `reviewer-core/INSIGHTS.md` headings, sections empty), `mcp-server/docs/README.md`, `mcp-server/docs/architecture.md`, `mcp-server/docs/context-measurements.md`
- Do:
  - `README.md`: what it is (one paragraph, link to the spec); prerequisites (A1–A4); install `cd mcp-server && npm ci`; run `npm start --silent` or `npm link` then `devdigest-mcp`; Claude Code: picked up from the committed project `.mcp.json` (M3) when Claude Code is started in the repo; outside the repo `claude mcp add devdigest -- node <abs>/mcp-server/bin/devdigest-mcp.mjs`; manual calls: `npm run call -- devdigest_list_agents '{}'`; env vars `DEVDIGEST_API_URL` (loopback only), `DEVDIGEST_RUN_TIMEOUT_S`; Inspector: `npm run inspect`, then raise Request Timeout / Maximum Total Timeout and keep "reset timeout on progress" on; Claude Code `MCP_TOOL_TIMEOUT=300000` if a run is cut; the five tools in a table (name, args, read-only, when to use); the target demo prompt and expected call chain.
  - `AGENTS.md` (map style of `reviewer-core/AGENTS.md`): commands (`npm test`, `npm run typecheck`, `npm run inspect`); where things live (`bin/`, `src/server.ts`, `src/tools/`, `src/api-client.ts`, `src/resolve.ts`, `src/select.ts`, `src/schemas.ts`, `src/config.ts`); conventions (stdout = protocol only, log to stderr; no `server/` import except `@devdigest/shared`; parse every API response with a contract; no LLM keys/DB; tool errors via `ToolError` with a next step; `process.env` only in `config.ts`; read tools carry `readOnlyHint`); gotchas (tsx resolves tsconfig from cwd → always launch through the bin; contracts resolve `zod` from `server/node_modules` at runtime; outputSchema requires `structuredContent` on every non-error result; Inspector 2.x needs newer Node); do not touch (`../server/src/vendor/shared` from here); read when (spec, `../TESTING.md`, INSIGHTS, engineering-insights).
  - `docs/README.md`: index of `architecture.md`, `context-measurements.md`.
  - `docs/architecture.md`: one mermaid flowchart `Claude Code -->|stdio JSON-RPC| devdigest-mcp -->|HTTP 127.0.0.1:3001| API`, `devdigest-mcp -.->|alias| server/src/vendor/shared`; module roles; the `devdigest_run_agent_on_pr` sequence (start → poll → reviews), decision A in one line with a link to the design doc.
  - `docs/context-measurements.md`: table with rows baseline (no MCP) / + full GitHub MCP / + GitHub MCP limited toolsets (`repos,pull_requests`) / + Tool Search on / + devdigest, columns "MCP tools tokens", "total context", "date", "notes", values `—` to fill; exact config for each row (A8, A9): local `docker run -i --rm -e GITHUB_PERSONAL_ACCESS_TOKEN -e GITHUB_READ_ONLY=1 [-e GITHUB_TOOLSETS=repos,pull_requests] ghcr.io/github/github-mcp-server`, remote `claude mcp add --transport http github https://api.githubcopilot.com/mcp/ -H "Authorization: Bearer <token>" -H "X-MCP-Readonly: true" [-H "X-MCP-Toolsets: repos,pull_requests"]`; how to read `/context`; a "read-only during the demo" checklist line. No token values in the file.
- Skills: — (docs); security for the measurements doc (no secrets)
- Depends on: S10
- Check: `test -L mcp-server/CLAUDE.md && readlink mcp-server/CLAUDE.md` prints `AGENTS.md` · `grep -rnE "console\.log|process\.stdout" mcp-server/src mcp-server/bin` prints nothing · `grep -rn "ghp_\|github_pat_" mcp-server/` prints nothing.

### S13. Repo wiring (docs and root map)
- Package / layer: root / docs
- Files: `AGENTS.md`, `docs/architecture.md`, `docs/README.md`, `TESTING.md`
- Do:
  - `AGENTS.md`: Stack bullet `` `mcp-server/` — stdio MCP server `devdigest-mcp` (MCP TS SDK 1.x), thin HTTP client of the local API ``; "Where things live" row `| \`mcp-server/\` | \`devdigest-mcp\` stdio MCP server over the local API | npm |`; "Read when" first bullet lists `mcp-server/` among the packages.
  - `docs/architecture.md`: "Package dependencies" — "Five independent packages"; diagram adds `MCP["mcp-server/"] -->|"REST only, 127.0.0.1"| SERVER` and `MCP -.->|"alias to ../server/src/vendor/shared"| SSHARED`; rule bullet "`mcp` talks to `server` over HTTP only and imports nothing from `server` except the shared contracts; it holds no keys and no DB access."; ownership table row "MCP tools for coding agents | `mcp-server/` | [mcp architecture](../mcp-server/docs/architecture.md)"; links line at the top adds `[mcp](../mcp-server/docs/architecture.md)`; documentation layout `<package>` list adds `mcp`.
  - `docs/README.md`: per-package table row for `mcp-server/` (README, docs, architecture, specs, insights).
  - `TESTING.md`: suite map row `| mcp | \`mcp-server/\` | unit (tools, fetch faked) | vitest | \`mcp-server.yml\` | no |` and a short "**mcp**" paragraph (fake fetch, `InMemoryTransport` listing, stdio smoke self-skips without `server/node_modules`); "Running locally" adds `cd mcp-server && npm test`.
- Skills: — (docs)
- Depends on: S12
- Check: `grep -n "mcp-server/" AGENTS.md docs/architecture.md docs/README.md TESTING.md` shows each edit; links resolve (`ls mcp-server/docs/architecture.md mcp-server/specs/README.md mcp-server/INSIGHTS.md`).

### S14. Whole-change verification and insights
- Package / layer: mcp
- Files: `mcp-server/INSIGHTS.md` (via `engineering-insights`)
- Do: run "Verification (whole change)"; record non-obvious facts (e.g. installed SDK version quirks, tsx tsconfig/cwd behaviour) through the `engineering-insights` skill.
- Skills: typescript-expert
- Depends on: S13
- Check: all commands below pass; `git status --short` shows no change under `server/`, `client/`, `reviewer-core/`, `e2e/`.

### M1. (main session) CI workflow `.github/workflows/mcp-server.yml`
- Files: `.github/workflows/mcp-server.yml` (new) — copy of `reviewer-core.yml` with `name: mcp`, header comment explaining the shared-contracts path filter, `paths: ['mcp-server/**', 'server/src/vendor/shared/**', '.github/workflows/mcp-server.yml']` for push (main) and pull_request, `working-directory: mcp`, `cache-dependency-path: mcp-server/package-lock.json`, steps `npm ci`, `npm run typecheck`, `npm test`.
- Why main session: the implementer guard denies `.github/` (`guard.mjs:60`).
- Depends on: S1 (lockfile exists)
- Check: on the PR, the `mcp` workflow runs and is green; the stdio test shows as skipped.

### M2. (main session, optional) Agent tooling covers `mcp-server/`
- Files: `.claude/skills/pr-self-review/routing.json` (add `mcp-server/**/*.ts` to `typescript-expert` include, `zod` includeIfContent paths, `security` include with `**/*.test.ts` excluded; `mcp-server/AGENTS.md` to the repo-rules docs and `mcp-server/**` to its include), `.claude/agents/hooks/guard.mjs` (add `mcp` to `SPEC_FILE`, the `TEST_FILE` list (`^mcp\/test\/`) and `DOC_FILE` (`mcp-server/README.md`, `mcp-server/docs/*.md`)).
- Why: without it `/pr-self-review` applies no lens to `mcp-server/`, and planner/test-writer/doc-writer cannot write there (this plan hit it).
- Depends on: —
- Check: `node --test` or the existing guard tests if present; `/pr-self-review` on the branch lists lenses for `mcp-server/src/**`.

### M3. (main session) Project `.mcp.json`, Tool Search, `.gitignore`
- Precondition A10: the user has moved the GitHub MCP entry and its token out of `.mcp.json` into `~/.claude.json`; check `grep -cE "ghp_|github_pat_|gho_|Bearer [A-Za-z0-9]" .mcp.json` prints `0` (count only, never print the file).
- Files: `.mcp.json` (rewritten to only `{ "mcpServers": { "devdigest": { "command": "node", "args": ["mcp-server/bin/devdigest-mcp.mjs"], "env": { "DEVDIGEST_API_URL": "http://127.0.0.1:3001", "MCP_TOOL_TIMEOUT": "150000" } } } }`), `.gitignore` (remove the `.mcp.json` lines added on 2026-12-05), `.claude/settings.json` (add `"ENABLE_TOOL_SEARCH": "true"` to `env`; the working tree already has an unrelated change in this file — merge, do not overwrite).
- Why main session: the implementer guard denies `.claude/` and root config files.
- Depends on: S10 (the bin exists)
- Check: `git check-ignore .mcp.json` prints nothing; the secret grep above prints `0`; `/mcp` in a fresh Claude Code session lists `devdigest` connected; `/context` shows the Tool Search state.

## Contracts and data
- Zod contracts: none added or changed; `diff -r server/src/vendor/shared client/src/vendor/shared` unchanged. Used read-only: `Agent`, `Repo`, `PrMeta`, `RunRequest` (shape of the POST body), `ReviewRunResponse`, `RunSummary`, `ReviewRecord`, `FindingRecord`, `ConventionList`, `ApiErrorBody`, `Severity`, `FindingCategory`, `Verdict`.
- MCP-local schemas (not contracts): tool inputs and outputs in `mcp-server/src/schemas.ts` (S6, Appendix A §Tools).
- Migration: no — no server change.

## Testing
Typological per `TESTING.md`: one happy path plus the edge that matters per tool; hermetic; `fetch` injected as a fake (`test/fake-api.ts`), never a real API, LLM or GitHub; no import from `server/` except contracts through the alias (reviewer-core INSIGHTS 2026-11-26).
- `test/config.test.ts` — happy: defaults; edge: non-loopback URL rejected.
- `test/api-client.test.ts` — happy: parse `GET /agents`; edges: `ECONNREFUSED` → `./scripts/dev.sh` hint; `ApiErrorBody` → code + message.
- `test/resolve.test.ts` — unknown agent lists names + `devdigest_list_agents`; unknown PR lists known numbers; repo match is case-insensitive.
- `test/select.test.ts` — severity order/filter, dismissed excluded, counts before filter; latest per agent; text cap.
- `test/read-tools.test.ts` — `devdigest_get_conventions` accepted-only and empty hint (non-error); `devdigest_get_blast_radius` isError naming `devdigest_get_findings`.
- `test/get-findings.test.ts` — happy: per-agent latest, CRITICAL first; edge: running `run_id` → `pending_run`, not isError.
- `test/run-agent-on-pr.test.ts` — happy: start → running → done → structured verdict, one POST; edges: unknown agent (no POST), timeout → `status: running`.
- `test/server.test.ts` — `InMemoryTransport`: 5 tools, `readOnlyHint` correct, schemas present, instructions, one call validated by the SDK.
- `test/stdio.test.ts` — bin from a foreign cwd answers initialize; stdout only JSON; self-skips without `server/node_modules/zod`.
- Manual (not automatable here): Inspector check, Claude Code demo chain, `/context` numbers.

## Verification (whole change)
- mcp (from `mcp-server/`): `npm ci` · `npm run typecheck` · `npm test` · `grep -rnE "console\.log|process\.stdout" src bin` (empty) · `grep -rn "process\.env" src | grep -v src/config.ts` (empty) · `grep -rn "from '\.\./\.\./server\|from \"\.\./\.\./server" src test` (empty: only the alias is used).
- Contracts: `diff -r server/src/vendor/shared client/src/vendor/shared` (repo root) — same output as before the change (empty today is not guaranteed: `docs/architecture.md:36` notes drift; the point is "no new diff").
- server / client / reviewer-core: not changed → no run required; `git status --short server client reviewer-core e2e` empty.
- Manual, on the running dev stack (`./scripts/dev.sh`), by the user:
  1. `cd mcp-server && npm run inspect` → 5 tools, schemas, read-only hints; call `devdigest_list_agents`; `devdigest_run_agent_on_pr` on a seeded/imported PR; bad agent / PR / repo → hints; stop the API → `./scripts/dev.sh` hint.
  2. Start Claude Code in the repo (project `.mcp.json`, M3), approve the `devdigest` server, check `/mcp` shows it connected; ask "review PR #3 in <owner/name> with Security Reviewer, any critical findings?"; confirm the chain `devdigest_list_agents → devdigest_run_agent_on_pr → devdigest_get_findings` and that the finding titles match the DevDigest PR page.
  3. Fill `mcp-server/docs/context-measurements.md`; GitHub MCP configured read-only.
- e2e flows that may break: none (no client or server change).

## Definition of done
- All acceptance criteria in Appendix A (= `mcp-server/specs/M4-mcp-server.md`) checked; automated ones by the tests above, manual ones by the user's demo (Inspector, Claude Code chain, `/context` table filled).
- S0–S14 checks pass; M1 workflow green on the PR; M3 done; M2 done or recorded as a follow-up.
- No change under `server/`, `client/`, `reviewer-core/`, `e2e/`; no secret in any file.
- Spec status moved to `built` by the doc-writer/main session after the demo.

## Risks and open questions
- **tsx path mapping for out-of-project files** — whether tsx applies `paths` (`zod` → `mcp-server/node_modules/zod`) to imports inside `server/src/vendor/shared` is unverified; A7 relies on `server/node_modules` instead. If a user runs the MCP without server deps installed, it fails at start with "Cannot find package 'zod'". Documented in README gotchas.
- **Two zod instances at runtime** (contracts from server's zod, tools from mcp's). Mitigated by never passing contract schemas to the SDK and by S10's call test; record any surprise in INSIGHTS.
- **`GET /repos/:id/pulls` is slow** (GitHub sync + up to N diff-stat backfills) and is a cache write behind read tools — acceptable per design; `REQUEST_TIMEOUT_MS = 30000` bounds it.
- **Rate limits** shared with the web app (120/min per IP; 10/min for POST review). A demo with the web app open plus polling stays well below; 429 is mapped to a next step.
- **In-flight reuse**: if a run for the same PR+agent is already running, the API returns it and the tool waits on it — not a "new" run, but the right result.
- **Large reviews**: no cap on the number of findings, only on string length. If a review has many findings the response can still be large; consider a cap (e.g. 30 per review + `omitted` count) if the demo shows it.
- **Untrusted text reaches Claude Code** as data (finding text is LLM output over PR content). No denylist by rule; the security-reviewer agent should look at how the text summary frames it.
- **Planner/test-writer/doc-writer guards** do not know `mcp-server/` (M2). Until M2, specs/tests/docs for `mcp-server/` are written by the implementer or main session.
- **Implementer scope**: `.claude/agents/implementer.md` describes work "in server and client" and names reviewer-core/e2e "when the plan says so"; this plan says so for `mcp-server/` and for root docs. If the implementer refuses, run S0–S14 from the main session.
- Open question (non-blocking): should the spec index status move to `approved` when this plan is approved? Default: leave `draft` until built.

### Adapter / business-logic boundary

`mcp-server/` is an outer adapter of the server: it reaches only the server's HTTP routes and imports nothing from services, repositories or domain. Three places where the boundary is thin:

- **Open question — "a disabled agent is not run" lives in the MCP (`resolve.ts`).** The API accepts any `agentId` (`server/src/modules/reviews/service.ts:43-53`). By meaning this is a domain rule of `ReviewService`; kept only in the MCP, any other API caller bypasses it. This plan keeps the check in the MCP (no API change, as agreed). Should the API refuse a disabled agent? If yes, that is a separate small change in the `reviews` domain (the first API change, with its own server spec and test), after which the MCP check becomes a redundant safeguard.
- **Duplicated display rule — `latestReviewPerAgent` (`mcp-server/src/select.ts`) repeats `server/src/modules/pulls/domain.ts:49`.** It is a display rule, not core logic, but it is a twin: if the server changes which review counts as latest, the MCP drifts. Mitigation: the JSDoc names the twin, and the rule is recorded in `mcp-server/INSIGHTS.md`. A later option is a server route that returns the latest review per agent.
- **Adapter work, accepted as is — resolving `owner/name` + PR number to UUIDs and polling until the run finishes.** This translates the model's terms to the API and waits for the result. It contains no domain decision.

## Out of scope
Real blast radius (homework; only the stub with its final schema); `list_prs` / `list_repos`; any server/API, contract, client or e2e change; auth; streaming run events beyond progress notifications; publishing the package to npm; an ADR for approach A (the design doc records it; doc-writer may add `docs/decisions/NNNN-mcp-thin-http-client.md`); filling the `/context` numbers (user, during the demo); architecture and security review (separate agents); commits and the PR.

---

## Appendix A — `mcp-server/specs/M4-mcp-server.md` (verbatim)

```markdown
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
  `devdigest_get_conventions`, `devdigest_get_blast_radius` (stub).
- Every tool: a description that says when to call it, flat primitive
  arguments, a compact structured response (`structuredContent` matching a
  declared `outputSchema`), and errors that name the next step. Read tools
  carry `readOnlyHint: true`.
- Server `instructions` that say which tasks DevDigest tools are for.
- `/context` cost measured and recorded; GitHub MCP read-only in the demo.

## Non-goals

- No `list_prs` / `list_repos` (gh and GitHub MCP do this).
- No real blast radius (homework). No server/API, contract or client change.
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
5. **devdigest_get_blast_radius** — (not implemented yet) which code a PR's changes can
   affect. Args `{ repo, pr }`. Read-only. Always an error: "devdigest_get_blast_radius
   is not implemented yet (planned in homework). Next: Use devdigest_get_findings for
   the review result." Its output schema `{ repo, pr, affected: [{ file,
   symbol?, reason }] }` is final, so the homework only replaces the body.

### Errors that name the next step

Every error result is `isError: true` with text `<message> Next: <step>`.

- API down: "DevDigest API is not reachable at <url>. Next: Start it with
  ./scripts/dev.sh from the repo root."
- Unknown repo: "Repo 'x/y' is not imported in DevDigest. Imported: a/b,
  c/d. Next: Import it in the DevDigest web app, or use one of the imported
  repos."
- Unknown PR: "PR #N not found in a/b. PRs known to DevDigest: #1 title,
  #3 title… Next: Refresh the PR list in the DevDigest web app, or use a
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
  `GET /pulls/:id/reviews`, `GET /repos/:id/conventions`.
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
- [ ] `devdigest_get_blast_radius` is an error that points to `devdigest_get_findings`.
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
| own command, any cwd, clean stdout | `test/stdio.test.ts` (self-skips without `server/node_modules`) |
| run in one call; timeout → running | `test/run-agent-on-pr.test.ts` |
| latest per agent, order, dismissed, filter, running run_id | `test/select.test.ts`, `test/get-findings.test.ts` |
| accepted-only conventions; stub error | `test/read-tools.test.ts` |
| errors name the next step | `test/resolve.test.ts`, `test/api-client.test.ts` |
| config loopback-only | `test/config.test.ts` |
| Inspector, Claude Code chain, `/context`, GitHub read-only | manual, during the demo |

## Related specs

- None in other packages (no server, client, reviewer-core or e2e change).
- Design: `docs/superpowers/specs/2026-12-05-devdigest-mcp-design.md`.
- Plan: `docs/plans/devdigest-mcp.md`.

## Open questions

- Exact Claude Code switch for Tool Search and the tool-timeout default are
  confirmed at demo time (`MCP_TOOL_TIMEOUT` raises the timeout).
- Whether to cap the number of findings per review if the demo shows large
  responses.
```

## Appendix B — `mcp-server/specs/README.md` (verbatim)

```markdown
# mcp — specs

One spec per milestone feature, written before the code. A spec here covers this
package's part of the feature: MCP tools, their argument and output schemas, and
the API routes they consume. Lessons go in [`../INSIGHTS.md`](../INSIGHTS.md).

- Name files `M<n>-<feature>.md`.
- Start from [`_template.md`](_template.md).
- The milestone list is the [roadmap in the main README](../../README.md#roadmap).
- When a feature spans packages, each package gets its own spec with the same
  file name, and each links to the others under "Related specs".
- Package architecture is in [`../docs/architecture.md`](../docs/architecture.md);
  cross-package rules are in [`../../docs/architecture.md`](../../docs/architecture.md).

## Index

Add a row when a spec is created.

| Spec | Milestone | Status |
|------|-----------|--------|
| [M4-mcp-server.md](M4-mcp-server.md) | M4 | draft |
```
