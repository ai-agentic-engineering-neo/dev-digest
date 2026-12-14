# Implementation Plan: Multi-Agent Review

## Requirements source
`specs/2026-12-14-multi-agent-review.md` (SPEC-2026-12-14-multi-agent-review, status approved), design transcription
`specs/2026-12-14-multi-agent-review.design.md`. User answers to the planner REVIEW (2026-12-14): mode multi-agent;
Q1 (a); Q2 (a); Q3 latest done review per agent + new "Findings" section above "Review runs"; spec Q3/Q4 assumptions
taken as written (not separately confirmed); R1–R5 included as proposals, not user-confirmed.

## Requirements
REQ-01…REQ-88 are the spec's AC-01…AC-88, **verbatim in the spec** (`REQ-nn ≡ AC-nn`). The fragment quoted below is
only the identifying part. "Q4-assumption" = rests on the spec's unconfirmed Q3/Q4 defaults.

| REQ | Quoted (spec) | Origin | Checked by |
|---|---|---|---|
| REQ-01 | "show a "PICK AGENTS TO RUN" picker that lists every enabled agent with a checkbox and its estimated duration, and no disabled agent" | source | `AgentPicker.test.tsx` |
| REQ-02 | "check every enabled agent … check exactly the stored agents that are still enabled" | source | `AgentPicker/helpers.test.ts` + RTL |
| REQ-03 | "clicks "Clear" … uncheck every agent" | source | RTL |
| REQ-04 | "label the picker's run button "Run multi-agent review (N)"" | source | RTL |
| REQ-05 | "no agent is checked … keep the picker's run button disabled" | source | RTL |
| REQ-06 | "start a review for exactly the checked agents, store that selection, and navigate to the results page … (also when N = 1)" | source | RTL (mocked mutation + router) |
| REQ-07 | "no agent is enabled … show the "no enabled agents" item that links to the Agents page and no run button" | source | RTL |
| REQ-08 | "PR is merged or closed … show the existing merged warning row … and still allow the run" | source | RTL |
| REQ-09 | ""Configure agents..." link … opens the Agents page" | source | RTL |
| REQ-10 | "leave the "Compose review" control and drawer unchanged" | source | diff review (no change under Compose files) |
| REQ-11 | ""Multi-Agent Review" sidebar item … highlighted on every Multi-Agent Review page" | source | `app-shell/helpers.test.ts`, nav entry |
| REQ-12 | "Pull request dropdown … list the pull requests of the active repository" | source | `ConfigureRun.test.tsx` |
| REQ-13 | "no pull request is selected … "Pick a pull request first" placeholder … run button disabled" | source | RTL |
| REQ-14 | "one card per enabled agent with its name, its `agents.description`, its estimated duration and cost, and a checkbox, with every card checked" | source | RTL |
| REQ-15 | ""Select all" … check every agent card" | source | RTL |
| REQ-16 | "median duration and the median cost of that agent's last 10 runs with status `done` (costs that are null are ignored…)" | source | `multi-agent-helpers.test.ts` (median) + `multi-agent.it.test.ts` (query) |
| REQ-17 | "no `done` run … "no estimate yet"" | source | RTL |
| REQ-18 | "time is the largest estimate … cost is the sum … followed by "parallel"" | source | `ConfigureRun/helpers.test.ts` |
| REQ-19 | "some checked agents have no estimate … mark it as partial; … none … "no estimate yet"" | source | helpers test |
| REQ-20 | "label the run button "Run multi-agent review (N)"" | source | RTL |
| REQ-21 | "zero agents are checked … disable the run button and show why" | source | RTL |
| REQ-22 | "start a review for exactly the checked agents on the selected PR and navigate to the results page" | source | RTL |
| REQ-23 | "no enabled agent … "Enable agents to run reviews" empty state with a link to the Agents page" | source | RTL |
| REQ-24 | ""Configure run" on a results page … that run's PR selected and that run's agents checked (… no longer enabled are left out)" | source | RTL (search params) |
| REQ-25 | "loading the PR list, the agent list or the estimates fails … error state with a retry action and keep the run button disabled" | source | RTL |
| REQ-26 | "receives `agentIds` … create one multi-agent run …, one agent run per distinct agent linked to it, and return the multi-agent run id with one `runs[]` entry per agent" | source | `multi-agent.it.test.ts` |
| REQ-27 | "`{agentId}` or `{all:true}` … behave as before and return no multi-agent run id (null)" | source | `.it` test |
| REQ-28 | "`agentIds` is empty, has more than 10 distinct ids, or is sent together with `agentId` or `all` … 422 and start nothing" | source | `contracts.test.ts` + `.it` |
| REQ-29 | "id in `agentIds` is not an agent of the workspace … 404 and start nothing" | source | `.it` |
| REQ-30 | "agent in `agentIds` is disabled … 409 `agent_disabled` and start nothing" | source | `.it` |
| REQ-31 | "treat repeated ids in `agentIds` as one agent" | source | `.it` + `reviews-helpers.test.ts` |
| REQ-32 | "PR does not exist … 404 and create no multi-agent run" | source | `.it` |
| REQ-33 | "already running on the PR … link that existing run …, mark its entry `reused: true` and not start a second run" | source | `.it` |
| REQ-34 | "load the PR diff and derive the PR intent at most once per start request" | source | `run-executor-parallel.test.ts` |
| REQ-35 | "run the agents … concurrently, with at most 4 … the others wait in a queued state. This applies to legacy `{all:true}` requests too" | source | executor unit test (max in-flight = 4, statuses) |
| REQ-36 | "one agent fails or is cancelled … every other agent … continue to its own end state" | source | executor unit test |
| REQ-37 | "shared diff load fails … mark every agent run … failed with the same error message and persist a trace for each" | source | executor unit test |
| REQ-38 | "`POST /runs/:id/cancel` … cancel only that run, including when it is still queued" | source | executor unit test + `.it` |
| REQ-39 | "derive a multi-agent run's status … `running` … `done` … `partial` … `failed` … `cancelled`" | source | `multi-agent-helpers.test.ts` |
| REQ-40 | "server restarts while agent runs … in flight … report those runs as failed after boot and the multi-agent run (shall) not stay `running`" | source | `.it` (reaper incl. `queued`) |
| REQ-41 | "`GET /multi-agent-runs/:id` … PR number and title, its status, one column per agent in selection order, the finding groups, the disagreement locations, the total duration … and the total cost" | source | `.it` + helpers test |
| REQ-42 | "unknown or belongs to another workspace … 404" | source | `.it` |
| REQ-43 | "`GET /pulls/:id/multi-agent-runs` … newest first, each with id, start time, status and agent count" | source | `.it` |
| REQ-44 | "results header the PR number and title, "N selected agents · parallel", the total duration and the total cost, and never the word "worktrees"" | source | `ResultsHeader.test.tsx` |
| REQ-45 | "Columns / Tabs toggle, remember the last chosen mode in this browser" | source | RTL |
| REQ-46 | "Columns mode … name, status, duration, cost, score, its finding cards (severity, title, `file:line`), its findings count and a "View trace" link" | source | RTL |
| REQ-47 | "more than 4 agent columns … normal width … scroll horizontally" | source | RTL (style: fixed min width, `overflowX: auto`) |
| REQ-48 | "queued or running … status, the elapsed time, the last Live Log line and a Cancel action, updated from the run's event stream" | source | RTL with mocked stream hook |
| REQ-49 | "reaches `done` … score, cost, duration and findings … without a page reload" | source | RTL (stream end → refetch) |
| REQ-50 | "fails … "failed", the stored error text and "View trace" … other columns keep updating" | source | RTL |
| REQ-51 | "cancelled … "cancelled" and "View trace"" | source | RTL |
| REQ-52 | "event stream … disconnects … re-read the run's status from the API on reconnect" | source | hook test (`multi-agent.test.ts`) |
| REQ-53 | ""View trace" … open the existing run trace drawer … Live log while it runs and the trace when it has ended" | source | RTL |
| REQ-54 | "Tabs mode … one tab per agent with its score, an agent summary card (score, summary, View trace, duration, cost) and the agent's findings as expandable cards" | source | RTL |
| REQ-55 | "expands a finding in Tabs mode … severity, title, category, `file:line`, confidence as a percentage, rationale, suggested fix … Accept, Dismiss, Learn and Turn into eval case" | source | RTL |
| REQ-56 | "render "Learn" disabled with an explanation … not render "Reply to author"" | source | RTL |
| REQ-57 | "accepts or dismisses a finding … change only that original finding" | source | RTL (one POST, one id) |
| REQ-58 | "existing "Turn into eval case" rules … (enabled only after … accepted or dismissed)" | source | reuse of `EvalCaseAction` |
| REQ-59 | "agent was deleted after the run … still show its column with the agent name recorded for the run" | source | `.it` (name from link row) |
| REQ-60 | "repository was not indexed when the run started … "diff-only (repo not indexed)" badge" | source | `.it` (`diff_only`) + RTL |
| REQ-61 | "switch from the results page to any earlier multi-agent run of the same PR" | source | RTL |
| REQ-62 | "loading the results fails … error state with a retry action" | source | RTL |
| REQ-63 | "similar when … different agent runs, … normalized file paths are equal …, inclusive line ranges overlap, and either … categories are equal or the Jaccard … at least 0.5" | source, Q4-assumption | `shared-grouping.test.ts` |
| REQ-64 | "groups as the connected sets … same groups regardless of their order" | source, Q4-assumption | grouping test (permutations) |
| REQ-65 | "representative by highest severity, then highest confidence, then the earliest agent in selection order" | source | grouping test |
| REQ-66 | "keep every original finding … expose … finding id, agent id, agent name, run id, severity, confidence, title, rationale and suggestion" | source | grouping test + contract |
| REQ-67 | "compute groups when results are read, without storing them and without any LLM or network call" | source | no table/column for groups; pure module |
| REQ-68 | "title has no words … file, line and category rule only" | source, Q4-assumption | grouping test |
| REQ-69 | ""also found by: <agent names>" chip" | source | RTL |
| REQ-70 | "results header the number of duplicate findings that were grouped" | source | RTL + helpers test |
| REQ-71 | "PR page Findings tab … group as one card with the representative's title, severity and `file:line` and one chip per author" | source | `GroupedFindings.test.tsx` |
| REQ-72 | "expands a group card … every original finding with its author and its own actions and accepted / dismissed state" | source | RTL |
| REQ-73 | "finding that has no similar finding as a normal single card" | source | RTL |
| REQ-74 | "each finding group, and each finding not in a group, as one location with its `file:line` and the representative's title" | source | `multi-agent-helpers.test.ts` |
| REQ-75 | "one take per agent of this multi-agent run, and no take for an agent outside it" | source, Q4-assumption | helpers test |
| REQ-76 | "severity and its finding title … "did not flag" … "did not run" … "pending"" | source, Q4-assumption | helpers test + RTL |
| REQ-77 | "no reason text under "did not flag"" | source, Q4-assumption | RTL |
| REQ-78 | "conflict when at least one done agent flagged it and at least one done agent did not, or … different severities" | source | helpers test |
| REQ-79 | ""Show only conflicts" is on … only conflict locations; … off … every location" | source | RTL |
| REQ-80 | ""No conflicts — the agents agree on every flagged location."" | source | RTL |
| REQ-81 | "only one agent … not show the "Where agents disagree" block" | source | RTL |
| REQ-82 | "trace its tokens in, tokens out and cost (or "n/a" when the cost is unknown)" | source | `TraceBody` RTL |
| REQ-83 | ""Grounding gate" section that lists every finding the model proposed with "kept" or "dropped" and … the gate's reason" | source | executor unit test + RTL |
| REQ-84 | "kept and dropped counts … equal to the run's grounding summary" | source | executor unit test |
| REQ-85 | "failed or was cancelled before the gate ran … the gate was not reached" | source | executor unit test + RTL |
| REQ-86 | "trace … stored before this feature … show "not recorded"" | source | RTL + `contracts.test.ts` (old trace parses) |
| REQ-87 | "render model-written text … and PR titles as text or through the existing Markdown renderer without raw HTML" | source | RTL (`<img onerror>` title renders as text) |
| REQ-88 | "show the "also found by" names and agent names only from the workspace's agent records and run records" | source | names come from link `agent_name`; RTL |
| REQ-89 | "the existing 10/min rate limit on `POST /pulls/:id/review` stays" | source NFR | route config unchanged |
| REQ-90 | "`GET /multi-agent-runs/:id` answers within 500 ms … for 10 agents with 50 findings each; grouping is deterministic and does no I/O beyond the database reads" | source NFR | grouping test on 500 findings (< 100 ms budget in-test); fixed number of queries (no per-run query loop) |
| REQ-91 | "Live status reaches the UI within 2 s of the server event while the SSE connection is open" | source NFR | SSE-driven (no polling on the live line); manual |
| REQ-92 | "Tests use the mocked LLM / GitHub / git adapters; no keys. DB-backed tests are `*.it.test.ts`" | source NFR | file names, `adapters/mocks.ts` |
| REQ-93 | "All user-facing strings go through next-intl (`runs`, `prReview` namespaces)" | source NFR | review; RTL with messages |
| REQ-94 | "checkboxes and the conflicts toggle have labels; status changes are announced through a polite live region; the Columns / Tabs toggle is keyboard operable" | source NFR | RTL (`getByLabelText`, `aria-live="polite"`, `role="radiogroup"`/buttons) |
| REQ-95 | "Agent names in the picker and on agent cards meet normal text contrast" | source NFR | style uses `var(--text-primary)` |
| REQ-96 | Queued state stored as `agent_runs.status = 'queued'` plus `started_at` / `finished_at` columns (generated migration) | Q1 | `.it` + executor test |
| REQ-97 | Link stored in table `multi_agent_run_agents (multi_agent_run_id, agent_run_id, position, agent_id, agent_name)` | Q2 | schema + `.it` |
| REQ-98 | PR Findings tab groups only the latest done review of each agent, in a new "Findings" section above "Review runs"; accordions unchanged | Q3 | `GroupedFindings.test.tsx`, `helpers.test.ts` |
| REQ-99 | Grouping rule is one pure module `vendor/shared/grouping.ts`, identical in both copies, used by server and client | R1 — proposed, not user-confirmed | `checks.sh contracts-sync`; imports |
| REQ-100 | Executor saves the trace BEFORE marking a run ended (`done`/`failed`/`cancelled`) | R2 — proposed, not user-confirmed | executor unit test (call order) |
| REQ-101 | Boot reaper writes `error = 'Server restarted while the run was in flight'` and `finished_at` | R3 — proposed, not user-confirmed | `.it` |
| REQ-102 | New routes live in a separate plugin file; the service takes narrow dependencies, not `Container` | R4 — proposed, not user-confirmed (placement refined, see Steps S6) | `checks.sh boundaries`, review |
| REQ-103 | `RunTrace.grounding_gate` is optional; absent = "not recorded" | R5 — proposed, not user-confirmed | `contracts.test.ts` |

## Non-goals
- NON-01 "No changes to the Compose review drawer, `ci/`, `agent-runner/`, `reviewer-core` or `mcp/`."
- NON-02 "No new MCP tool; legacy `{agentId}` and `{all}` requests keep their current behaviour and create no group."
- NON-03 "No "Learn" behaviour (Memory) and no "Reply to author"."
- NON-04 "No LLM call for grouping or for "did not flag" reasons."
- NON-05 "No sidebar items other than "Multi-Agent Review" (Memory, Agent Performance, CI Runs are out of scope)."
- NON-06 "No git worktrees."

## Execution mode
multi (user choice Q0).

## Context used
- `CLAUDE.md`, `server/CLAUDE.md`, `client/CLAUDE.md`, `mcp/CLAUDE.md`, `reviewer-core/CLAUDE.md`; `INSIGHTS.md`, `server/INSIGHTS.md`, `client/INSIGHTS.md`.
- INSIGHTS that matter:
  - server 2026-11-30 `reapStaleRuns` on `buildApp` → `.it` tests insert in-flight rows AFTER building the app.
  - server 2026-11-30 `checks.sh boundaries` fails on old violations once a file is edited → new routes in a separate plugin file (as `pulls/lookup-routes.ts`).
  - server 2026-11-26 `skills.it` flake: `completeAgentRun` before `saveRunTrace` (REQ-100 addresses it).
  - server 2026-11-26/12-09 review `.it` tests reach real keys → build the app with `secrets: { get: async () => undefined }`, `HOME=<empty dir>`.
  - server 2026-12-09 two-stage `drizzle-kit generate` only when dropping+adding (not the case here); read generated SQL for `--` lines; drizzle-kit via `./node_modules/.bin/drizzle-kit generate` with nvm node on PATH.
  - server 2026-12-09 `contracts-sync` compares changed hunks; do not edit lines that already differ between copies.
  - server 2026-11-30 disabled agent = 409 → picker lists enabled agents only.
  - client 2026-12-03 `vendor/shared` runtime import needs `extensionAlias` (present) — verify the grouping import in a real `next dev`/`next build`.
  - client 2026-12-09 `FindingCard` child-mock rule: parent suites `vi.mock` the `EvalCaseAction` module path — paths change when FindingCard moves.
  - client 2026-11-27 reuse `src/lib/severity.ts` (`SEVERITY_RANK`) and `src/lib/hooks/run-settled.ts`; no `user-event` (use `fireEvent`); `Tabs` renders plain buttons; `Toggle` is `role="switch"` without a name; jsdom has no `scrollIntoView`; ICU `{` in messages.
  - root 2026-12-04 contract-consumer tests belong to the contract track's boundaries.
- Code facts (code wins over the spec where they differ):
  - `server/src/platform/sse.ts` `RunBus.complete()` deletes the cancel flag, and `ReviewService.cancelRun` calls `cancel` then `complete` → a RUNNING agent never sees `isCancelled` and its later `completeAgentRun('done')` overwrites `cancelled`. The executor must also treat `isComplete(runId)` as cancelled and `completeAgentRun` must not overwrite an ended row (Step S3/S2). Needed for REQ-36/38/51.
  - `agent_runs` has no agent name; `agent_id` is set null on agent delete → REQ-59 via the link row's `agent_name`.
  - `p-queue@^8.1.1` is already a server dependency (`platform/jobs.ts`); no install step.
  - `reviewer-core` `reviewPullRequest` returns `review.findings` (kept) and `dropped[{finding, reason}]`; `groundingSummary` = `kept/(kept+dropped) passed` → REQ-83/84 need no reviewer-core change.
  - MCP `get-findings` maps any unknown status to `running`; MCP imports `@devdigest/shared` as types only → adding `queued` and `multi_agent_run_id` does not require MCP changes.
  - `POST /pulls/:id/review` hand-parses `RunRequest.parse(req.body ?? {})` on purpose (empty body → 400 `invalid_run_request`). Keep that parse (a `schema.body` would turn the empty body into 422); ZodError → 422 via `app.ts`.
  - `IdParams` is `z.string().uuid()`.
  - `client/messages/en/runs.json` has `conflicts.*` and `page.*`; `page.meta` contains "fan-out via p-queue" — REQ-44 forbids only "worktrees"; replace `page.meta` text with the spec's "N selected agents · parallel" wording.
- Specs: `specs/2026-12-14-multi-agent-review.md`, `.design.md`.

## Affected modules
| Package | Path | New/modify | Reuse |
|---|---|---|---|
| shared (both copies) | `{server,client}/src/vendor/shared/contracts/{platform,review-api,trace,observability}.ts`, `grouping.ts` (new), `index.ts` | modify/new | existing `Severity`, `FindingRecord`, `Conflict` shapes |
| server | `src/db/schema/runs.ts` | modify | `multiAgentRuns` table |
| server | `src/db/migrations/**` | generated only | `pnpm db:generate` |
| server | `src/db/rows.ts` | modify (new row aliases if the file aliases rows) | — |
| server | `src/modules/reviews/repository/run.repo.ts`, `repository.ts` | modify | existing functions |
| server | `src/modules/reviews/repository/multi-agent.repo.ts` | new | `review.repo.ts` finding mapping |
| server | `src/modules/reviews/run-executor.ts`, `constants.ts` | modify | `RunLogger`, `traceFromBuffer` |
| server | `src/modules/reviews/service.ts`, `helpers.ts`, `routes.ts` | modify | `pickRunnable`, `resolveTargets` |
| server | `src/modules/reviews/multi-agent-service.ts`, `multi-agent-routes.ts`, `multi-agent-helpers.ts` | new | `findingRowToDto`, shared `groupFindings` |
| server | `src/modules/index.ts` | modify | — |
| client | `src/lib/hooks/multi-agent.ts` (new), `reviews.ts`, `index.ts` | new/modify | `api`, `API_BASE`, `useRunEvents` pattern |
| client | `src/lib/format.ts` (new) | new (promoted `formatCost`, `formatTokens`) | from `app/repos/[repoId]/pulls/helpers.ts` |
| client | `src/components/finding-card/`, `src/components/run-trace-drawer/` | moved from `app/repos/[repoId]/pulls/[number]/_components/` | as is |
| client | `src/vendor/ui/nav.ts`, `messages/en/{runs,prReview}.json` | modify | `activeKeyFor` already maps `/multi-agent` |
| client | `app/repos/[repoId]/pulls/[number]/_components/AgentPicker/` (new), `PrDetailHeader`, `page.tsx`, `RunReviewDropdown/` (deleted), `FindingsTab/_components/GroupedFindings/` (new), `RunHistory` | new/modify | `Checkbox`, `EmptyState`, `FindingCard` |
| client | `app/multi-agent/page.tsx`, `_components/ConfigureRun/`; `app/multi-agent/runs/[id]/page.tsx`, `_components/MultiAgentResults/` | new | `usePulls`, `useActiveRepo`, `useAgents`, `RunTraceDrawer`, `FindingCard` |

## Contracts
All edits made identically in `server/src/vendor/shared` and `client/src/vendor/shared` (diff both first; the four files differ today only in comments). No Drizzle row in a contract.

- `platform.ts` `RunRequest`: `{ agentId?: string; all?: boolean; agentIds?: string[] /* uuid, min 1 */ }` + `superRefine`: `agentIds` with `agentId` or `all` → issue; distinct `agentIds` > 10 → issue (REQ-28). `MAX_AGENTS_PER_RUN = 10` exported.
- `review-api.ts` `ReviewRunResponse` + `multi_agent_run_id: string | null` (REQ-26/27).
- `trace.ts`:
  - `AgentRunStatus = z.enum(['queued','running','done','failed','cancelled'])`.
  - `RunSummary` + `started_at`, `finished_at` (`z.string().nullish()`); status comment lists `queued`. `RunDetail` inherits.
  - `GroundingDecision = { title, file, start_line, end_line, status: 'kept'|'dropped', reason: string|null }`; `RunTrace.grounding_gate?: { reached: boolean; decisions: GroundingDecision[] }` (REQ-83–86, REQ-103).
- `observability.ts` (replaces the unused A5 shapes; update the header comment: the route is `POST /pulls/:id/review`):
  - `MultiAgentRunStatus = z.enum(['running','done','partial','failed','cancelled'])`.
  - `AgentColumn = { run_id, agent_id: string|null, agent_name, provider|null, model|null, status: AgentRunStatus, error: string|null, verdict|null, score|null, summary|null, duration_ms|null, cost_usd|null, started_at|null, finished_at|null, findings: FindingRecord[] }` (drop `AgentColumnFinding`).
  - `FindingGroupMember = { finding_id, agent_id: string|null, agent_name, run_id, severity, confidence, title, rationale, suggestion: string|null }` (REQ-66).
  - `FindingGroup = { key, representative_finding_id, file, start_line, end_line, title, severity, members: FindingGroupMember[] }` (only groups with ≥ 2 members).
  - `ConflictTake = { run_id, agent_id: string|null, persona /* agent name */, verdict: Severity | 'ignored' | 'did_not_run' | 'pending', note /* finding title, '' otherwise */ }` (`ignored` = "did not flag").
  - `Conflict = { key, file, line, title, conflict: boolean, takes: ConflictTake[] }` (all locations; `conflict` flags REQ-78).
  - `MultiAgentRun = { id, pr_id, pr_number|null, pr_title|null, ran_at, status, agent_count, diff_only: boolean, total_duration_ms, total_cost_usd|null, duplicates_grouped, columns, groups, conflicts }`.
  - `MultiAgentRunListItem = { id, ran_at, status, agent_count }`; `MultiAgentRunList = { runs: MultiAgentRunListItem[] }`.
  - `AgentEstimate = { agent_id, duration_ms: number|null, cost_usd: number|null, sample_size: int }`; `AgentEstimates = { estimates: AgentEstimate[] }`.
- `grouping.ts` (new, pure TS, no zod runtime, type imports only; exported from `index.ts` in both copies — REQ-99):
  - `GroupableFinding = { id, run_id, agent_id|null, agent_name, agent_order: number, file, start_line, end_line, category, title, severity, confidence, rationale, suggestion|null }`.
  - `normalizePath(p)`, `titleWords(t)` (lower-case, split on non-alphanumerics, drop empty), `titleJaccard(a,b)`, `areSimilar(a,b)` (REQ-63/68), `groupFindings(fs): { groups: FindingGroup[]; singles: GroupableFinding[] }` — union-find over pairs after a stable sort by `(agent_order, normalized file, start_line, id)`; representative per REQ-65; output order by severity rank, file, line, key (REQ-64). `SIMILARITY_JACCARD = 0.5`.
- API (new/changed; for client and mcp track reference):
  - `POST /pulls/:id/review` body `{ agentIds: uuid[] }` | `{ agentId }` | `{ all: true }` → `ReviewRunResponse` (+ `multi_agent_run_id`). 422 / 404 / 409 per REQ-28–32. Rate limit unchanged.
  - `GET /multi-agent-runs/:id` → `MultiAgentRun`; 404 unknown/foreign.
  - `GET /pulls/:id/multi-agent-runs` → `MultiAgentRunList` (newest first); 404 unknown PR.
  - `GET /multi-agent/estimates` → `AgentEstimates` for the workspace's enabled agents.
- DB (generated migration): `agent_runs.started_at timestamptz null`, `agent_runs.finished_at timestamptz null`; `multi_agent_runs.diff_only boolean not null default false` + index `(pr_id, ran_at)`; new `multi_agent_run_agents` (`multi_agent_run_id uuid not null` FK cascade, `agent_run_id uuid not null` FK → `agent_runs` cascade, `position integer not null`, `agent_id uuid null` FK → `agents` set null, `agent_name text not null`; PK `(multi_agent_run_id, agent_run_id)`; unique `(multi_agent_run_id, position)`; index `(agent_run_id)`). `agent_runs.status` stays `text` (new value `queued`, no enum).

## Skills for implementation
| Skill | Rules that apply | Steps |
|---|---|---|
| `zod` | enums for fixed strings (`schema-use-enums`); `.nullable()` vs `.nullish()` only for old data (traces); refinements via `superRefine` with clear messages; infer types with `z.infer`, never re-declare | C1, C2 |
| `onion-architecture` | routes only parse + one service call; services import no `drizzle-orm`/`db/schema`; transaction opened by the service, passed down (`withTransaction`); pure rules in `*-helpers.ts` taking `now` as an argument; repositories are the only table-aware code; new services take narrow deps (no `Container`); module-owned types out of repositories; errors via `NotFoundError`/`AppError` | S2–S7 |
| `fastify-best-practices` | zod `params` on every new route; separate plugin file registered in `modules/index.ts`; tests through `app.inject` | S5, S6 |
| `drizzle-orm-patterns` | composite PK via `primaryKey()`; `inArray` for batched reads; conditional `update … where … returning` as the state-transition guard; `db.transaction` | S1, S2 |
| `postgresql-table-design` | `timestamptz`; FK columns indexed manually; NOT NULL where required; status as `text` (evolving set) | S1 |
| `unit-testing` | pin the clock (`vi.setSystemTime`) for elapsed/duration; fakes only at I/O (container overrides, fake repo); `MockLLMProvider`; behaviour comment directly above every `expect`; `afterEach` cleanup, `app.close()` | all tests |
| `frontend-ui-architecture` | colocate, promote on second route consumer (FindingCard, RunTraceDrawer, `formatCost`) to `src/components` / `src/lib`; pages thin; data only through `src/lib/hooks/*`; pure logic in `helpers.ts`; constants in `constants.ts`; strings in `messages/`; `@/` imports via `index.ts`; no sibling-route imports | K1–K10 |
| `react-best-practices` | derive, don't store (selection summary, conflict filter, column live state derived from query + stream); state at lowest owner; components ≤ ~200 lines → split `_components/`; no effect-synced state | K5–K9 |
| `next-best-practices` | `'use client'` on interactive components; Next 15 async `params` in `page.tsx` (`use(params)` or async server page passing `id` down); `useSearchParams` under `Suspense` | K6, K7 |
| `react-testing-library` | test user-visible behaviour; query by role/label; mock only `@/lib/hooks/*` / fetch; fewer, longer flow tests | K-steps tests |

## Steps

**C1 · Contracts** · REQ-26/27/28/31/39/41/43/66/83–86/96/103 · both `contracts/{platform,review-api,trace,observability}.ts` · zod · tests: extend `server/test/contracts.test.ts` (RunRequest: empty array, 11 distinct, mixed, duplicates OK; old trace without `grounding_gate` parses) · depends on: — · track: contract

**C2 · Shared grouping module** · REQ-63–68, REQ-90, REQ-99 · both `vendor/shared/grouping.ts`, both `index.ts` (add one export line at the end, not touching drifted lines) · zod, unit-testing · tests: `server/test/shared-grouping.test.ts` (normalization `./`/`\`, overlap inclusive, category OR Jaccard, same-run never directly similar, transitive group, permutation-stable output, representative tie-breaks, empty title, 500 findings under 100 ms) · depends on: C1 · track: contract

**S1 · Schema + migration** · REQ-96/97/60 · `server/src/db/schema/runs.ts`, `src/db/rows.ts` (if it aliases rows), generated `src/db/migrations/*` · drizzle, postgresql · run `./node_modules/.bin/drizzle-kit generate` (nvm node on PATH), read the SQL for `--` lines, then `pnpm db:migrate` · depends on: — · track: server

**S2 · Run repository** · REQ-35/38/40/96/101 · `repository/run.repo.ts`, `repository.ts` · drizzle, onion:
- `createAgentRun(values & { status: 'queued' })` — new runs start `queued`.
- `markRunStarted(runId): Promise<boolean>` — `status='running', started_at=now()` WHERE `status='queued'`, returning.
- `completeAgentRun` sets `finished_at`; WHERE `status IN ('queued','running')`; returns `boolean` (never overwrites `cancelled`).
- `cancelRunIfRunning` covers `queued|running`, sets `finished_at`.
- `reapStaleRunningRuns` covers `queued|running` → `failed`, `error = REAPED_RUN_ERROR` (constants), `finished_at` (REQ-101).
- `activeRunsForPull` covers `queued|running`; `toRunSummary` adds `started_at`/`finished_at`.
- `ReviewRepository.withTransaction(fn: (repo: ReviewRepository) => Promise<T>)`; repo functions accept `Db` (tx is a `Db`-compatible handle, as `agents/repository.ts` does with `Db | Tx`).
- tests: `server/test/reviews-runs.it.test.ts` (transitions, reaper incl. queued with error text, cancel queued) · depends on: S1, C1 · track: server

**S3 · Executor: parallel, queued, cancel, gate** · REQ-34–38, REQ-83–85, REQ-100 · `run-executor.ts`, `constants.ts` (`MAX_PARALLEL_AGENTS = 4`, `REAPED_RUN_ERROR`) · onion, unit-testing:
- Pre-work (diff, intent) unchanged, once per call (REQ-34); `failAll` unchanged in meaning (REQ-37) and saves the trace first.
- Replace the `for … await` loop with `new PQueue({ concurrency: MAX_PARALLEL_AGENTS })`; add one task per job, `await queue.onIdle()`.
- Task: `if (!(await repo.markRunStarted(runId)))` → cancelled while queued: save `traceFromBuffer(...)` with `grounding_gate: { reached: false, decisions: [] }`, skip (REQ-38). Otherwise `runOneAgent`.
- `checkCancelled`: `runBus.isCancelled(runId) || runBus.isComplete(runId)` (see Context: `complete()` clears the flag).
- Success trace adds `grounding_gate: { reached: true, decisions }` built by a pure `buildGateDecisions(kept, dropped)` in `helpers.ts` (kept first, then dropped with reason) — counts equal `grounding` (REQ-84). Failure/cancel trace: `reached: false`.
- Order on every end path: `saveRunTrace` → `completeAgentRun` → `runBus.complete` (REQ-100).
- tests: new `server/test/run-executor-parallel.test.ts` with a fake `ReviewRepository` and a deferred-promise fake LLM (pattern of `run-executor-project-context.test.ts`): max 4 in flight with 6 jobs; diff loader and intent called once; one agent throws → others `done`; cancel a queued job → never starts, `cancelled`; cancel a running job → ends `cancelled`, not overwritten; diff failure → all `failed` with same message + trace each; gate kept/dropped counts. `server/test/reviews-helpers.test.ts`: `buildGateDecisions`, `dedupeIds` · depends on: S2, C1 · track: server

**S4 · Service: start with `agentIds`** · REQ-26–33, REQ-35, REQ-60 · `service.ts`, `helpers.ts` · onion:
- `resolveTargets(workspaceId, { agentId?, all?, agentIds? })`: `agentIds` → `dedupeIds` (first-occurrence order, REQ-31) → `agents.getById` each; missing → `NotFoundError` (REQ-29); disabled → existing 409 `agent_disabled` (REQ-30). All checks before any write.
- `runReview(workspaceId, prId, targets, { group: boolean }, logger)` → `{ runs, reviews, multi_agent_run_id }`. PR 404 before writes (REQ-32). When `group`: compute `diffOnly` = `!config.repoIntelEnabled || state.status ∈ {degraded, failed}` from `container.repoIntel.getIndexState(pull.repoId)` (error → `true`; implementer confirms the never-indexed result in `modules/repo-intel/service.ts` · `getIndexState`); inside `repo.withTransaction`: create `multi_agent_runs`, create `queued` runs for non-running agents, insert link rows for ALL agents (reused ones included, `position` = selection index, `agent_name`/`agent_id` from the agent row) (REQ-26/33/97). Legacy: no group, `multi_agent_run_id: null` (REQ-27).
- Background `executeRuns` unchanged in call shape.
- tests: `server/test/multi-agent.it.test.ts` (REQ-26–33, 40 — insert in-flight rows after `buildApp`; secrets override; mocked LLM) · depends on: S2, S3 · track: server

**S5 · Route `POST /pulls/:id/review`** · REQ-26–28, REQ-89 · `routes.ts` (only the handler body + header comment) · fastify, onion: keep `RunRequest.parse(req.body ?? {})`; `group = body.agentIds !== undefined`; return `{ pr_id, runs, reviews, multi_agent_run_id }`; rate-limit config untouched · tests: in `multi-agent.it.test.ts` · depends on: S4 · track: server

**S6 · Read side: service, helpers, routes** · REQ-16, REQ-39, REQ-41–43, REQ-59, REQ-60, REQ-63–67, REQ-70, REQ-74–78, REQ-88, REQ-90, REQ-102 · onion, fastify, drizzle. Placement: inside `modules/reviews/` (it owns `agent_runs`, `reviews`, `findings` and now `multi_agent_runs` + links; a separate module would read another module's tables) as a separate plugin file, like `pulls/lookup-routes.ts`:
- `repository/multi-agent.repo.ts` (composed into `ReviewRepository`): `insertMultiAgentRun`, `insertLinks`, `getMultiAgentRun(workspaceId, id)` (+ PR number/title, left join), `listMultiAgentRunsForPull(workspaceId, prId)` (+ agent count, statuses for derivation), `columnsForGroup(id)` (links ⨝ agent_runs ordered by `position`), `reviewsForRuns(runIds)` (one `inArray` query for reviews + one for findings), `recentDoneRuns(workspaceId, agentIds, 10)` (window `row_number() over (partition by agent_id order by ran_at desc)` where `status='done'`).
- `multi-agent-helpers.ts` (pure, `now: Date` passed in): `deriveGroupStatus(statuses)` (queued counts as running, REQ-39), `totals(group ranAt, columns, now)` (REQ-41), `toGroupable(columns)`, `buildLocations(groups, singles, columns)` (REQ-74–78; an agent with several findings in one location takes its highest severity), `duplicatesGrouped(groups)` (REQ-70), `median(values)` + `toEstimate(runs)` (REQ-16).
- `multi-agent-service.ts`: `class MultiAgentRunService { constructor(repo: ReviewRepository, agents: AgentsRepository, now: () => Date) }` — `getRun` (404 via `NotFoundError`, REQ-42), `listForPull` (PR 404), `estimates` (enabled agents).
- `multi-agent-routes.ts`: the 3 GET routes with `IdParams`; register `reviewsMultiAgent` in `modules/index.ts`.
- tests: `server/test/multi-agent-helpers.test.ts` (pure), `multi-agent.it.test.ts` (shape, order, 404 foreign, deleted agent keeps name, diff_only, estimates median with null costs, list newest first) · depends on: S1, S2, C1, C2 · track: server

**S7 · Server docs touch** · — · `server/src/modules/reviews/routes.ts` header comment only (done in S5) · track: server

**K1 · Data hooks** · REQ-06, REQ-22, REQ-41, REQ-43, REQ-48, REQ-49, REQ-52 · `client/src/lib/hooks/multi-agent.ts` (new), `reviews.ts`, `index.ts` · frontend-ui-architecture:
- `useMultiAgentRun(id)` (`["multi-agent-run", id]`, `refetchInterval` 4000 while `status === 'running'`), `usePrMultiAgentRuns(prId)`, `useAgentEstimates()`, `useStartMultiAgentReview()` (POST `{agentIds}`, invalidates `["reviews", prId]`, `["pr-runs", prId]`).
- `useRunStreams(runIds, onEnded)` → `Record<runId, { lastLine: string | null; ended: boolean }>`: one `EventSource` per run; on close/error → `onEnded(runId)` which invalidates the multi-agent query (REQ-49/52).
- `usePrRuns` refetch also while any run is `queued`.
- tests: `src/lib/hooks/multi-agent.test.ts` (stubbed `EventSource`, ended → invalidation) · depends on: C1 · track: client

**K2 · Promote shared UI** · REQ-53, REQ-55–58 · move `FindingCard/` → `src/components/finding-card/`, `RunTraceDrawer/` → `src/components/run-trace-drawer/`; `formatCost`/`formatTokens` → `src/lib/format.ts` (update all importers); update `vi.mock` paths in `FindingsPanel`, `DiffTab`, `InlineFinding` tests and nested messages paths; `FindingCard` gains an optional `extraActions?: ReactNode` slot rendered after `EvalCaseAction` (no flag props) · frontend-ui-architecture · tests: existing suites green after move · depends on: — · track: client

**K3 · Trace: cost n/a + Grounding gate** · REQ-82–86 · `src/components/run-trace-drawer/_components/TraceBody/`, new `_components/GroundingGateSection/`, `messages/en/runs.json` · tests: `TraceBody.test.tsx` (n/a, kept/dropped list with reasons as text, "not reached", "not recorded") · depends on: K2, C1 · track: client

**K4 · Sidebar + messages** · REQ-11, REQ-93 · `src/vendor/ui/nav.ts` (new group `GLOBAL` with only `{ key: "multi-agent", label: "Multi-Agent Review", icon: <existing icon>, href: "/multi-agent" }`), `messages/en/runs.json` (`page.*` reworded: no "worktrees"/"p-queue", picker/configure/results/conflicts keys) and `prReview.json` (picker keys) · tests: `app-shell/helpers.test.ts` adds `/multi-agent/runs/x` → `multi-agent` · depends on: — · track: client

**K5 · PR page picker** · REQ-01–10, REQ-94, REQ-95 · new `app/repos/[repoId]/pulls/[number]/_components/AgentPicker/{AgentPicker.tsx, helpers.ts, constants.ts (STORAGE_KEY), index.ts, AgentPicker.test.tsx, helpers.test.ts}`; replace usage in `PrDetailHeader.tsx`, adjust `page.tsx` props; delete `RunReviewDropdown/` · design screen 44 · own popover (outside-click close) with `Checkbox` from `@devdigest/ui`, estimate `~Ns` from `useAgentEstimates`; pure `initialSelection(enabledIds, stored)`; on run → `useStartMultiAgentReview` → save selection → `router.push('/multi-agent/runs/<id>')` · depends on: K1, K4 · track: client

**K6 · Configure run page** · REQ-12–25, REQ-94, REQ-95 · `app/multi-agent/page.tsx` (thin), `_components/ConfigureRun/{ConfigureRun.tsx, helpers.ts (summaryEstimate, preselect from `?pr=&agents=`), constants.ts, _components/{PrSelect, AgentCard, RunBar}}` · design screens 39/40 · uses `useActiveRepo`, `usePulls`, `useAgents`, `useAgentEstimates`, `useStartMultiAgentReview`; error + retry on any failed query (REQ-25) · tests: `ConfigureRun.test.tsx`, `helpers.test.ts` · depends on: K1, K4 · track: client

**K7 · Results page** · REQ-44–62, REQ-69, REQ-70, REQ-87, REQ-88, REQ-94 · `app/multi-agent/runs/[id]/page.tsx` (thin), `_components/MultiAgentResults/{MultiAgentResults.tsx, helpers.ts (columnView, elapsed with injected now), constants.ts (VIEW_MODE_KEY, COLUMN_WIDTH), _components/{ResultsHeader, EarlierRunsSelect, ViewToggle, ColumnsView, AgentColumnCard, TabsView, AgentSummaryCard, AlsoFoundByChip, LearnAction}}` · design screens 41–43 · live: `useRunStreams` for non-ended columns; Cancel → `useCancelRun`; View trace → `RunTraceDrawer` (`running` for queued/running); Tabs findings use `FindingCard` + `useFindingAction` (per-finding id, REQ-57) + `extraActions={<LearnAction/>}` (disabled with explanation, REQ-56); `aria-live="polite"` status region; Configure run → `/multi-agent?pr=<prId>&agents=<ids>` · tests: `MultiAgentResults.test.tsx`, `ResultsHeader.test.tsx`, `helpers.test.ts` · depends on: K1, K2, K4 · track: client

**K8 · Where agents disagree** · REQ-74–81, REQ-94 · `MultiAgentResults/_components/Disagreements/` · renders `conflicts` from the API; local toggle state; labelled switch; empty text; hidden when `agent_count === 1` · tests: `Disagreements.test.tsx` · depends on: K7 · track: client

**K9 · PR Findings tab grouping** · REQ-71–73, REQ-98, REQ-99 · `FindingsTab/FindingsTab.tsx`, new `FindingsTab/_components/GroupedFindings/{GroupedFindings.tsx, helpers.ts (latestDoneReviewPerAgent, toGroupable with agent_order by agent name), GroupCard, …}` · imports `groupFindings` from `@devdigest/shared`; section "Findings" above "Review runs"; group card expandable (no clickable child inside the disclosure row — client INSIGHTS 2026-12-04) listing originals as `FindingCard` with their own actions · tests: `GroupedFindings.test.tsx`, `helpers.test.ts`; verify the runtime import in `next dev` · depends on: C2, K2 · track: client

**K10 · Queued status label** · REQ-96 · `RunHistory/RunHistory.tsx` (+ test): `queued` gets its own label/style; delete action hidden for `queued` like `running` · depends on: C1 · track: client

## Parallel tracks
| Track | Steps | Boundaries | Wave |
|---|---|---|---|
| contract | C1, C2 | `server/src/vendor/shared/**`, `client/src/vendor/shared/**`, `server/test/contracts.test.ts`, `server/test/shared-grouping.test.ts` | 0 |
| server | S1–S7 | `server/src/db/schema/runs.ts`, `server/src/db/rows.ts`, `server/src/db/migrations/**` (generated only), `server/src/modules/reviews/**`, `server/src/modules/index.ts`, `server/test/reviews-runs.it.test.ts`, `server/test/run-executor-parallel.test.ts`, `server/test/reviews-helpers.test.ts`, `server/test/multi-agent-helpers.test.ts`, `server/test/multi-agent.it.test.ts`, `server/test/reviews.it.test.ts`, `server/test/run-executor-project-context.test.ts` | 1 |
| client | K1–K10 | `client/src/lib/**`, `client/src/components/finding-card/**`, `client/src/components/run-trace-drawer/**`, `client/src/components/app-shell/helpers.test.ts`, `client/src/vendor/ui/nav.ts`, `client/src/app/repos/[repoId]/pulls/**`, `client/src/app/multi-agent/**`, `client/messages/en/runs.json`, `client/messages/en/prReview.json` | 1 |

No `Track: main` step (no dependency install). mcp/core: no track (NON-01). Client works against the contract only.

## Agent handoffs
Run `/sdd-run plan=specs/2026-12-14-multi-agent-review.plan.md` in a new chat.

## Verification
- `sh .claude/scripts/checks.sh --changed` (from repo root).
- Server `.it` (needs Docker): `cd server && pnpm exec vitest run .it.test` with `HOME=<empty dir>`, empty `*_API_KEY`/`GITHUB_TOKEN`, `DOCKER_HOST` from the real HOME (server INSIGHTS); Rancher Desktop socket override if needed.
- `cd server && pnpm db:migrate` after generating; inspect the generated SQL for commented lines.
- `cd client && ./node_modules/.bin/next build` (or `next dev` load of `/repos/<id>/pulls/<n>?tab=findings`) to confirm the runtime `@devdigest/shared` grouping import resolves (client INSIGHTS 2026-12-03).
- `cd mcp && npm test` (unchanged package must stay green against the extended contracts).
- Manual: seeded PR, pick 5 agents → 4 running + 1 queued; cancel the queued one; reload mid-run.

## Risks & constraints
- Cancel race (existing bug found in `platform/sse.ts` + `ReviewService.cancelRun`): fixed only inside the executor/repository (S2/S3); `sse.ts` is not changed.
- `completeAgentRun` guard changes behaviour for any caller that wrote an ended row twice; `failAll` and the catch path are the only callers.
- `reviews.it`/`skills.it` may assert `status: 'running'` right after `POST /review` — now `queued` first; update assertions inside the server track (both files are in its boundaries; `skills.it` is not — if it fails on this, the main session decides).
- Concurrency raises provider rate-limit pressure: 4 parallel LLM calls per request.
- `contracts-sync`: edit only lines identical in both copies; the `index.ts` export goes at the end.
- First runtime client import of a shared function (`groupFindings`): must work in Next, not only in tsc/vitest.
- `reviews/routes.ts` is edited (handler body only); if `checks.sh boundaries` flags pre-existing violations there, they are old drift — report, do not refactor.
- Migrations: never hand-edit `server/src/db/migrations/**`.
- Spec Q3/Q4 assumptions (REQ-63–68, REQ-75–77) are approved with the spec but were not separately confirmed by the user.
- R1–R5 (REQ-99–103) are proposals, not user-confirmed; the user may drop them when approving this plan (dropping REQ-99 means the client copies the rule — the spec's "one place" then no longer holds).

## Open questions
- Confirm REQ-99–103 (R1–R5) when approving this plan.
- Exact never-indexed result of `getIndexState` (degraded vs missing row) — implementer confirms in `modules/repo-intel/service.ts`; rule fixed in S4.
