# Development Plan: Multi-Agent Review (M7)

- Specs: SPEC-05 — [server](../../server/specs/M7-multi-agent-review.md), [client](../../client/specs/M7-multi-agent-review.md)
- Packages: server, client (contracts in both `@devdigest/shared` copies; `reviewer-core` typecheck only)
- Execution mode: multi-agent — chosen by the user on 2026-12-20; three lanes, concurrency 2 (user limits, 2026-12-20)
- Status: implemented — 2026-12-20 (approved by the user: "Start the plan"; manual browser checks and the 300 ms read timing still open)

> **Revision 2 — 2026-12-20 (token-cost limits approved by the user):**
> - **Exactly three lanes:** `contracts` (S1, alone, first), `server` and `client`, which run in parallel after S1 at
>   concurrency 2. One implementer call per lane, three in total.
> - **No test-writer steps.** The former S2, S3 and S18 are folded into the implementer steps they served. Each step
>   writes its own tests (same files and cases as before) and keeps its own Check. The step numbers of the remaining
>   steps are unchanged, so S2, S3 and S18 no longer exist and S17b keeps its name.
> - **Checkpoint A is gone.** Phase (a) comes before phase (b) inside each lane. The client's S21 depends only on the
>   S1 contracts, not on the server's S20.
> - **Execution** records the post-implementation pipeline: the plan-verifier once, at most one fix round, then the
>   architecture-reviewer once.
> - **Matched against the amended specs** (D-1–D-6 now in the spec text, no AC renumbered). Added test cases:
>   - server AC-6: 33 entries and `"abc"`
>   - server AC-16: both deletions in one read, and every take `deleted`
>   - server AC-26: 51 ids → 422 in the it test
>   - server AC-28: 7001 ms + 8000 ms → 7501 ms
>   - server AC-31: from a `done` run only, and a newer `kind = 'summary'` review is ignored
>   - client AC-4: the latest read is refetched after a launch, a fresh render shows the link, and a 404 shows none
> - The three planner's readings are now accepted by the user.
>
> Revision 1 — 2026-12-20 (user emphasis on client AC-28): "View trace" became its own step, S17b, with its own component test.

## Goal and definition of done

A reviewer picks up to 8 agents on a PR (from the PR page picker or the Configure run page) and launches them as one
**multi-run**. The agents run in parallel, at most 4 at a time per launch, through the existing review execution. The
multi-run is stored with a link table and read back as one column per agent, with totals and a pre-run estimate from
past runs. Phase (b) adds location groups ("Where agents disagree"), computed in code from stored findings with no
model call.

- [ ] Every AC of the linked specs (server AC-1–AC-31, client AC-1–AC-45) has a step and a test, and passes (see Traceability). The one exception is client AC-30, which is checked by hand.
- [ ] Decisions D-1 to D-7 below are built and tested.
- [ ] "View trace" in every column and every tab opens the shared `RunTraceDrawer`, unchanged, for that column's `run_id`: the Agent Run header, configuration, stats, prompt assembly, copy raw output, and the live log while running. No new trace UI exists under `client/src/app/repos/[repoId]/multi-agent/`.
- [ ] `GET /multi-agent-runs/:id` answers within 300 ms for 8 agents × 50 findings on the dev database. This is a non-functional target, checked by hand once by the plan-verifier. No automated timing test.
- [ ] Nothing changes under `ci/` or `agent-runner/`. The staged `agent-runner/` files on the branch are left as they are.
- [ ] `scripts/check.sh contracts`, `server`, `server it`, `client` and `reviewer-core` are green; `pnpm build` (client) is green.

## Requirements review

All items were answered by the user on 2026-12-20, and the spec-creator has written D-1 to D-6 into both specs
(changelog entry "amendments decided by the user after the planner's requirements review"; no AC renumbered).

- Resolved D-1: the 300 ms read limit is a target, checked by hand once on the dev database (server spec Non-functional).
- Resolved D-2: a column whose run is `done` but whose review was deleted is `deleted`, as a column and in every group's take (server AC-16 as amended). Applied in S7, S8, S10, S19, S20.
- Resolved D-3: a column's findings are `FindingRecord[]`; `MultiAgentRun` gains `pr_title` and a nullable `total_duration_ms`; columns gain `error` and the statuses `cancelled | deleted`; takes have the AC-19 kinds. Applied in S1.
- Resolved D-4: the reviews module changes are (a) `ReviewService` built once in `platform/container.ts` and shared; (b) two new `ReviewRepository` reads; (c) a run cancelled while queued is skipped and its flag cleared. Applied in S5, S6.
- Resolved D-5: the "Open in Multi-Agent Review" link on the PR page comes from `GET /pulls/:id/multi-agent-runs/latest`, survives a reload, and is hidden on 404 (client AC-4 as amended). Applied in S12, S13.
- Resolved D-6: estimates `agent_ids` is a comma-separated list of 1–50 UUIDs, and anything else gives 422 (AC-26). An even-count median is the mean of the two middle values, ms rounded (AC-28). "Current model" ignores the provider. AC-31 counts only `kind = 'review'` reviews from a `done` run. Launch ids are UUIDs, at most 32 raw entries and at most 8 distinct; a malformed id gives 422 (AC-6). Applied in S1, S6, S7, S9.
- Resolved D-7 (user emphasis on client AC-28): "View trace" in each column and each tab opens the same `RunTraceDrawer` the PR page uses, whole and unchanged. It is an explicit step (S17b) with its own component test for a running and a finished run. No new trace UI.
- Accepted by the user (formerly the planner's readings):
  - A checked Configure card takes the palette entry of its position among the checked agents in list order (= column order); an unchecked card is neutral (client AC-24).
  - A `deleted` column whose run no longer exists shows no "View trace" button; every other status shows it, including D-2.
  - The limit of 4 applies per launch, so two simultaneous launches may run 8 calls.
- Recommendations accepted:
  - The link table has no FK on `run_id` or `agent_id` (S4).
  - The overlap rule is a guarded copy (S19).
  - The limiter is hand-written in `reviews/domain.ts` (S5).
  - Configure run preselection is carried in the URL (S15).
  - `formatTokenPair` moves to `src/lib/` (S11).
  - The `nav.ts` exception applies (S14).
  - Phase (a) runs before phase (b) inside each lane.
- Execution limits (user, 2026-12-20): three lanes, concurrency 2, no test-writer steps, and the reduced post-implementation pipeline (see Execution).
- Recommendations rejected or deferred: none.

## Context found

- `multi_agent_runs` exists and is never written: `server/src/db/schema/runs.ts:51`. It is already registered in the `src/db/schema.ts` object (line 37 import list).
- Unused contracts to change: `AgentColumnFinding`, `AgentColumn`, `ConflictTake`, `Conflict` and `MultiAgentRun` in `server/src/vendor/shared/contracts/observability.ts:22-86`. Nothing imports them in server, client, reviewer-core or mcp-server. The two shared copies are byte-identical today, and `server/test/eval-contract-copies.test.ts` guards that.
- `Severity` is `'CRITICAL' | 'WARNING' | 'SUGGESTION'` (`contracts/findings.ts:11`). `FindingRecord` = `Finding` + `review_id`, `accepted_at` and `dismissed_at` (`contracts/review-api.ts:15`). `ReviewRunTarget` = `{ run_id, agent_id, agent_name }` (`review-api.ts:45`).
- `ReviewService` is built inside `server/src/modules/reviews/routes.ts:37`, not in the container. Its private `startQueue` (`service.ts:28`) serializes the "already running" check (`service.ts:139`).
- `ReviewRunExecutor.executeRuns` runs the agents one after another (`server/src/modules/reviews/run-executor.ts:192`). Diff, intent and `failAll` run once before the loop. The shared `RunLogger` narrows to one run through `forRun(runId)` (`run-executor.ts:250`), so the agents can run in parallel.
- `RunEvents` has `isCancelled`, `clearCancelled` and `complete` (`reviews/ports.ts:186`). `cancelRun` marks the DB row cancelled and leaves the flag for the runner to clear (`service.ts:96`).
- `ReviewRepository` exposes `listRunsForPull(ws, prId) → RunSummary[]` (status, error, duration, cost, score) and `reviewsForPull(prId) → ReviewRecord[]` (with findings, `run_id`, `kind`): `server/src/modules/reviews/repository.ts:45,59`. Other modules already read reviews data through `container.reviewRepo` (eval, brief, pulls). `reviews.run_id` cascades from `agent_runs` (`db/schema/reviews.ts:24`).
- `container.pullStore.getById(ws, id)` returns a `ReviewPull` with `number` and `title` (`reviews/ports.ts:27`). `container.agentsRepo.list(ws)` returns every agent (`agents/repository.ts:63`).
- `overlaps(a, b)` is in `server/src/modules/eval/domain.ts:40`. `eval/index.ts` exports only `type EvalService`.
- `p-queue` is a server dependency, but `run-executor.ts` is ring 1 (`core-no-packages`).
- The rate limit pattern is `config: { rateLimit: { max: 10, timeWindow: '1 minute' } }` (`reviews/routes.ts:57`). The 422 envelope code `validation_error` is set in `server/src/app.ts:128`.
- Client:
  - `FindingCard` takes `f: FindingRecord`, `defaultExpanded`, `onAction`, `pending`, `repoFullName` and `headSha`.
  - `RunTraceDrawer` is a **default export** with props `{ runId, agentName, prNumber, findings = [], running = false, onClose }` (`client/src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/RunTraceDrawer.tsx:36`). It opens on "log" (`LiveLogStream` over `useRunEvents([runId])`) while `running`, and otherwise on "trace" (`useRunTrace(runId)`). Its test is `RunTraceDrawer.test.tsx` beside it.
  - `RunTraceDrawer/helpers.ts:4` imports `formatTokenPair` from `app/repos/[repoId]/pulls/helpers.ts:65`, which `pulls/_components/RunCostBadge` also uses.
- Client: `RunReviewDropdown` is used only by `PrDetailHeader.tsx:83`. `useFindingAction` invalidates only `reviews(prId)` (`client/src/lib/hooks/reviews.ts:177`). `invalidatePrRuns` is private in `reviews.ts:59`. `usePrActiveRuns` polls every 4000 ms.
- Client: queries do not toast on 4xx (`client/src/lib/error-policy.ts:5`). Mutations toast unless `meta: { errorUi: "inline" }`. `ApiError.status` is available (`client/src/lib/api.ts:8`).
- Client: `activeKeyFor` already returns `"multi-agent"` (`client/src/components/app-shell/helpers.ts:19`). The sidebar items are in `client/src/vendor/ui/nav.ts`, and its test is `client/src/components/app-shell/Sidebar.test.tsx`. The icon registry has `Layers` (`client/src/vendor/ui/icons.tsx`).
- Client: `client/messages/en/runs.json` already has a `page` namespace for "Multi-Agent Review" (`title`, `meta` with "fan-out via p-queue", `noAgents`, …) that no code uses yet. `formatCost` prints three decimals ("$0.060"), while client AC-11/14 require "$0.06".
- INSIGHTS that shape this plan:
  - `server/INSIGHTS.md` 2026-12-13: a new table must also be added to the schema object in `src/db/schema.ts`.
  - `server/INSIGHTS.md` 2026-12-06: `domain.ts`/`constants.ts` cannot import another module's `index.ts`; mirror the value and add a guard test.
  - `server/INSIGHTS.md` 2026-11-21 / 2026-11-22: read cost only from `done` runs; null when none is known; round the sum to 10 decimals.
  - `server/INSIGHTS.md` 2026-11-28: `pnpm db:generate` prompts (and fails without a TTY) when one change drops a column and adds another; this plan only adds.
  - `server/INSIGHTS.md` 2026-12-13: one repository class implementing two ports cannot have two methods with the same name and different arity.
  - `server/INSIGHTS.md` 2026-12-13: the reapers run in `server.ts`, not `buildApp`.
  - `client/INSIGHTS.md` 2026-12-13: a nav `key` must equal `activeKeyFor(pathname)`.
  - `client/INSIGHTS.md` 2026-12-13: a component that gains a React Query hook breaks tests that use a bare `NextIntlClientProvider`; use `renderWithProviders`.
  - `client/INSIGHTS.md` 2026-12-13: when polling several runs, count `isError` as ended.
  - `client/INSIGHTS.md` 2026-12-13: `findByRole` on a button that is disabled until a list loads resolves too early; await a row first.
  - `client/INSIGHTS.md` 2026-11-23: `@devdigest/ui` `Dropdown` is click-to-close with fixed items; there is no popover primitive.
  - `client/INSIGHTS.md` 2026-11-29: jsdom has no layout.
  - `client/INSIGHTS.md` 2026-12-06: jsdom has no `scrollIntoView`; call it as `el?.scrollIntoView?.()`.
  - `client/INSIGHTS.md` 2026-12-13: `rerender` keeps the providers.
- Docs vs code: none left. The amended server spec lists the three reviews-module changes (D-4).

## Affected packages and modules

| Package | Module / route / page | New or changed | Spec ACs |
|---|---|---|---|
| server + client | `src/vendor/shared/contracts/observability.ts` (both copies) | changed | server AC-1, 6, 10–12, 19–23, 26 |
| server | `db/schema/runs.ts`, `db/schema.ts`, new migration | changed / new | server AC-10, 14–17 |
| server | `modules/reviews/` (`domain.ts`, `constants.ts`, `run-executor.ts`, `routes.ts`, `repository.ts`, `repository/*.ts`) | changed | server AC-3, 4, 8, 27–31 |
| server | `platform/container.ts` | changed | server AC-8 |
| server | `modules/multi-agent/` (domain, constants, ports, service, repository, routes, index) | new | server AC-1–AC-31 |
| server | `modules/index.ts` | changed | server AC-1 |
| client | `src/components/finding-card/`, `src/components/run-trace-drawer/` (moved, unchanged), `src/lib/token-pair.ts` | moved | client AC-28, 32, 33 |
| client | `src/lib/hooks/multi-agent.ts`, `query-keys.ts`, `reviews.ts`, `src/lib/multi-agent-run.ts`, `src/lib/format-cost.ts` | new / changed | client AC-1, 3, 4, 11, 13–15, 25, 34 |
| client | PR page `_components/AgentPicker/` (replaces `RunReviewDropdown`), `PrDetailHeader` | new / changed | client AC-1–AC-7 |
| client | `src/vendor/ui/nav.ts`, `Sidebar.test.tsx` | changed | client AC-9 |
| client | `/repos/[repoId]/multi-agent` (Configure run) | new | client AC-8, 10–20, 24 |
| client | `/repos/[repoId]/multi-agent/[multiRunId]` (results, trace drawer wiring, disagree block) | new | client AC-21–AC-45 |
| client | `messages/en/runs.json`, `messages/en/prReview.json` | changed | all client ACs with text |

## Constraints applied

- **One Zod schema per contract, in both copies.** Source: `AGENTS.md`, `zod`. S1 edits both `observability.ts` files identically and runs the copy guard test. No parallel types in the client or server.
- **Onion rings.** Source: `onion-architecture`.
  - `multi-agent/domain.ts` is pure and imports only `@devdigest/shared`, `zod` and its own `constants.ts`.
  - The service takes a `deps` object of ports.
  - Rows stop in `multi-agent/repository.ts`.
  - Wiring sits at the top of `multi-agent/routes.ts` (one consumer) and in `platform/container.ts` for the shared `ReviewService`.
  - `routes.ts` has no Drizzle.
- **No cross-module internals.** Source: `onion-architecture`. multi-agent never imports `modules/reviews/**`, `modules/agents/**` or `modules/eval/**`.
  - It declares structural ports (`RunStarter`, `RunReader`, `EstimateReader`, `AgentDirectory`, `PullLookup`) in `multi-agent/ports.ts`.
  - Those ports are wired to `container.reviewService`, `container.reviewRepo`, `container.agentsRepo` and `container.pullStore`.
  - The overlap rule is copied into `multi-agent/domain.ts`, with a guard test against `eval/domain.ts` `overlaps` (`server/INSIGHTS.md` 2026-12-06).
- **A module writes only its own tables.** Source: `onion-architecture`. multi-agent writes `multi_agent_runs` and `multi_agent_run_agents` only. It reads `agent_runs`, `reviews` and `findings` through `ReviewRepository` methods, two of them new (D-4b).
- **No npm package in ring 1.** Source: `onion-architecture` `core-no-packages`. The limiter is a hand-written `runWithLimit` in `reviews/domain.ts`; `p-queue` is not imported.
- **Migrations are generated, never edited.** Source: `AGENTS.md`. S4 changes `db/schema/runs.ts` and `db/schema.ts`, then runs `pnpm db:generate`. The change only adds a table and an index, so drizzle-kit asks no rename question.
- **Grounding gate and `wrapUntrusted` unchanged.** Source: `AGENTS.md`. No prompt change. Finding texts and summaries are returned as data and rendered as text or through `Markdown`. No new LLM call.
- **Fastify handlers are thin.** Source: `fastify-best-practices`, `onion-architecture`.
  - Schemas go in the route options (`params`, `body`, `querystring`, `response`).
  - The launch route gets the same per-route rate limit as `POST /pulls/:id/review` (10/min).
  - A missing body goes through `z.preprocess((b) => b ?? {}, …)`, so it reaches the 422 validator as `{}`.
- **Workspace scoping.** Source: `security`. Every read and launch scopes the PR, the agents and the multi-run by `workspaceId` from `getContext` (server AC-5, AC-13). The agent ids are validated as UUIDs at the edge.
- **Client data flow.** Source: `frontend-architecture`. Data flows page → hook in `src/lib/hooks/multi-agent.ts` → `src/lib/api.ts`. No `fetch` or `useQuery` in components; query keys only in `query-keys.ts`. Query data is not copied into state; it is derived through helpers.
- **Client placement.** Source: `frontend-architecture`.
  - `FindingCard` and `RunTraceDrawer` gain a second route, so they move to `src/components/` (move, no copy, no re-export left behind).
  - `formatTokenPair` gains a consumer outside its route (the moved drawer), so it moves to `src/lib/token-pair.ts`.
  - The estimate formatting and the 8-agent limit serve the PR page and the Configure page (unrelated routes), so they go in `src/lib/multi-agent-run.ts`.
  - The agent palette serves the Configure page and the nested results page, so it goes in the route folder `app/repos/[repoId]/multi-agent/`.
- **Client view files.** Source: `frontend-architecture`. Every new `.tsx` holds only components. Rules go in `helpers.ts` with `helpers.test.ts`, values in `constants.ts`, styles in `styles.ts`, and all text under `messages/en/`.
- **One trace UI.** Source: D-7; client spec Non-goal "no new trace view".
  - The results page renders the default export of `@/components/run-trace-drawer` with its existing props and nothing around or inside it.
  - No new trace component, hook or message key under `multi-agent/`.
  - `RunTraceDrawer` is not edited after the S11 move. A change it would need is a plan revision.
- **No `Dropdown` for multi-select.** Source: `client/INSIGHTS.md` 2026-11-23; spec D11. The picker is a local popover built from `@devdigest/ui` primitives, with Escape and focus return.
- **`useSearchParams` needs a Suspense boundary.** Source: `next-best-practices`. Both new `page.tsx` files are thin and wrap their client component in `<Suspense>`.
- **`vendor/ui` exception.** Source: `client/AGENTS.md` (do not touch); spec "Module interactions" (deliberate extension). Only one item is added to `NAV` in `src/vendor/ui/nav.ts`, as the M5 and M6 pages did. Nothing else in `vendor/ui` changes.
- **Three lanes, disjoint files.** Source: user limits 2026-12-20.
  - Lane `contracts` touches only the two `observability.ts` copies (and barrels) plus its contract test.
  - Lane `server` touches only `server/` (excluding `server/src/vendor/shared`).
  - Lane `client` touches only `client/` (excluding `client/src/vendor/shared`).
  - Each lane is one implementer call that runs its steps in the listed order.
- **Do not touch:** `ci/**`, `agent-runner/**` (including the staged files), `server/clones/**`, `repo-intel/pipeline/**`, `.env` files, every `specs/` folder, and applied migrations.

## Steps

Lane order:
- `contracts`: S1.
- `server`, phase (a): S4 → S5 → S6 → S7 → S8 → S9 → S10. Phase (b): S19 → S20.
- `client`, phase (a): S11 → S12 → S13 → S14 → S15 → S16 → S17 → S17b. Phase (b): S21.

The step numbers S2, S3 and S18 are intentionally unused (folded in revision 2).

### S1. Contracts: multi-run, launch, estimate (both copies)
- Package / layer: contracts
- ACs: server AC-1, AC-6, AC-7, AC-10, AC-11, AC-12, AC-19, AC-20, AC-21, AC-22, AC-26; D-3, D-6
- Context:
  - server AC-1: launch answers with `multi_agent_run_id` and one run per distinct agent.
  - server AC-6: an empty list, more than 32 raw entries, more than 8 distinct ids, or a non-UUID entry → 422 `validation_error`.
  - server AC-10: the read returns the PR (id, number, title), `ran_at`, and columns in request order with run id, agent id, agent name, status `running|done|failed|cancelled|deleted`, error, duration, cost, score, verdict, summary and findings.
  - server AC-11, AC-12: `total_cost_usd` and `total_duration_ms` may be null.
  - server AC-19: a take is one of `flagged` (with severity and finding ids), `not_flagged`, `failed`, `cancelled`, `running`, `deleted`.
  - server AC-20: no reason text.
  - server AC-21: a dismissed finding is marked.
  - server AC-22: `conflict` flag.
  - server AC-26: `agent_ids` is a comma-separated list of 1–50 UUIDs, else 422. The estimate is duration ms, cost USD, basis `this_pr|history|none`, sample, plus the AC-31 summary.
  - D-3: column findings are `FindingRecord[]`.
  - Both copies must stay byte-identical (`server/test/eval-contract-copies.test.ts`). `reviewer-core` type-checks against the server copy.
- Agent: implementer — Lane: contracts
- Files: `server/src/vendor/shared/contracts/observability.ts`, `client/src/vendor/shared/contracts/observability.ts` (identical edit). If a barrel needs it, `src/vendor/shared/index.ts` in both, identically. New test `server/test/multi-agent-contracts.test.ts`.
- Do: in the "Multi-Agent Review" section, replace the old shapes. Leave `AgentStats` and the curator contracts untouched. Update the file header comment to name the new routes.
  - Delete `AgentColumnFinding`.
  - `AgentColumnStatus = z.enum(['running','done','failed','cancelled','deleted'])`.
  - `AgentColumn = { run_id: string, agent_id: string, agent_name: string, provider: string|null, model: string|null, status: AgentColumnStatus, error: string|null, verdict: Verdict.nullable(), score: int|null, summary: string|null, duration_ms: int|null, cost_usd: number|null, findings: FindingRecord[] }`. Import `FindingRecord` and `Verdict` from their contract files.
  - `TakeFinding = { id: string, title: string, severity: Severity, dismissed: boolean }`.
  - `ConflictTake = { agent_id, agent_name, kind: z.enum(['flagged','not_flagged','failed','cancelled','running','deleted']), severity: Severity.nullable() /* flagged only */, title: string|null /* the take's most severe finding */, findings: TakeFinding[] /* empty unless flagged */ }`. It has no `note` or `persona`.
  - `Conflict` (one location group) = `{ file, line /* smallest start */, title, severity: Severity /* most severe in group */, conflict: boolean, takes: ConflictTake[] }`.
  - `MultiAgentRun = { id, pr_id, pr_number: int, pr_title: string, ran_at: string, agent_count: int, total_duration_ms: int|null, total_cost_usd: number|null, columns: AgentColumn[], groups: Conflict[] }`.
  - `MultiAgentRunRequest = z.object({ agent_ids: z.array(z.string().uuid()).min(1).max(32).refine(ids => new Set(ids).size <= 8, { message: 'At most 8 distinct agents per run' }) })`.
  - `MultiAgentRunStarted = { multi_agent_run_id: string, runs: ReviewRunTarget[] }`.
  - `EstimateBasis = z.enum(['this_pr','history','none'])`.
  - `AgentEstimate = { agent_id, duration_ms: int|null, cost_usd: number|null, basis: EstimateBasis, sample: int, last_summary: string|null }`.
  - `AgentEstimatesQuery = z.object({ pr_id: z.string().uuid(), agent_ids: z.preprocess(v => typeof v === 'string' ? v.split(',').map(s => s.trim()).filter(Boolean) : v, z.array(z.string().uuid()).min(1).max(50)) })`.
  - Export the inferred types.
- Tests: with the step — `server/test/multi-agent-contracts.test.ts`. Request: `[]`, 9 distinct, 33 entries and `"abc"` fail; 9 entries with 8 distinct pass. Query: `"a,b"` splits; 51 ids and a non-UUID fail. A take parses without any note field.
- Skills: zod
- Depends on: —
- Check: `scripts/check.sh contracts` · `scripts/check.sh server typecheck test -- test/multi-agent-contracts.test.ts test/eval-contract-copies.test.ts` · `scripts/check.sh reviewer-core typecheck`

### S4. Link table and migration
- Package / layer: server / db schema (phase a)
- ACs: server AC-10, AC-14, AC-15, AC-16, AC-17
- Context:
  - AC-15: a column stays with its launch-time agent name after the agent is deleted.
  - AC-16: a column stays after its run is deleted.
  - AC-14: the newest multi-run of a PR.
  - A run can belong to two multi-runs (spec edge cases).
  - Agreed: no FK on `run_id` or `agent_id`. A cascade from `agent_runs` would delete the link row, and a SET NULL would lose the column key.
  - `server/INSIGHTS.md` 2026-12-13: register the table in the `src/db/schema.ts` object.
  - `server/INSIGHTS.md` 2026-11-28: add only.
- Agent: implementer — Lane: server
- Files: `server/src/db/schema/runs.ts`, `server/src/db/schema.ts`, `server/src/db/migrations/00NN_*.sql` + `meta/` (generated).
- Do:
  - Add the index `multi_agent_runs_pr_ran_idx` on `(pr_id, ran_at desc)` to `multiAgentRuns`.
  - Add `multiAgentRunAgents = pgTable('multi_agent_run_agents', …)`:
    - `multi_agent_run_id` uuid not null, FK → `multi_agent_runs.id` on delete cascade
    - `position` integer not null
    - `run_id` uuid not null, no FK. Comment: a snapshot that survives `DELETE /runs/:id`.
    - `agent_id` uuid not null, no FK. Comment: survives agent deletion.
    - `agent_name` text not null
    - primary key `(multi_agent_run_id, position)`
    - index on `run_id`
  - Add it to the `schema.ts` import and object.
  - Run `pnpm db:generate` from `server/`. Do not edit the generated SQL.
- Tests: covered by S10 (it).
- Skills: drizzle-orm-patterns, postgresql-table-design, onion-architecture
- Depends on: S1
- Check: `scripts/check.sh server typecheck deps` · `cd server && pnpm db:generate` (then `git status server/src/db/migrations` shows exactly one new SQL file plus meta, with only `CREATE TABLE multi_agent_run_agents` and the two `CREATE INDEX`)

### S5. Reviews: at most 4 agents in flight, skip cancelled queued runs
- Package / layer: server / reviews domain + run executor (phase a)
- ACs: server AC-3, AC-4; D-4c
- Context:
  - AC-3: while a launch has more than one agent queued, keep up to 4 agents' review calls in flight and start the next as soon as one ends. This also applies to "Run all" through `POST /pulls/:id/review`.
  - AC-4: one failing or cancelled agent never stops the others.
  - D-4c: a run cancelled while queued is skipped at its turn: no LLM call, `events.clearCancelled(runId)` and `events.complete(runId)`. The DB row is already `cancelled` through `cancelRun`.
  - `core-no-packages`: no `p-queue` in `run-executor.ts`.
- Agent: implementer — Lane: server
- Files: `server/src/modules/reviews/constants.ts`, `server/src/modules/reviews/domain.ts`, `server/src/modules/reviews/run-executor.ts`; new test `server/test/reviews-concurrency.test.ts`.
- Do:
  - `constants.ts`: `REVIEW_CONCURRENCY = 4`.
  - `domain.ts`: `export async function runWithLimit<T>(items: readonly T[], limit: number, worker: (item: T) => Promise<void>): Promise<void>`. It starts `min(limit, n)` workers and starts the next item as soon as one settles. A rejected worker does not stop the rest. It resolves once every item has settled and never rejects.
  - `run-executor.ts`: replace the `for … of jobs` loop at line 192 with `runWithLimit(jobs, REVIEW_CONCURRENCY, async (job) => { … })`, keeping the body (logging, the `runOneAgent` call, the catch). At the top of the worker: `if (this.deps.events.isCancelled(job.runId)) { this.deps.events.clearCancelled(job.runId); this.deps.events.complete(job.runId); return; }`.
  - The pre-work (diff, intent, `failAll`) stays once per launch.
- Tests: with the step — `server/test/reviews-concurrency.test.ts`:
  - `runWithLimit` unit cases: order, limit, a rejected worker.
  - `ReviewService` with hand-written fakes on the pattern of `server/test/reviews-cancel.test.ts` (fake store, fake run bus, a blocking LLM fake): 6 agents → 4 calls before any release, the 5th after one release (AC-3); agent 2 of 3 throws → 1 and 3 `done`, 2 `failed` with its error (AC-4); a queued run cancelled before its turn → no LLM call, flag cleared (D-4c).
  - The existing reviews unit tests stay green.
- Skills: onion-architecture
- Depends on: S4
- Check: `scripts/check.sh server typecheck deps test -- test/reviews-concurrency.test.ts test/reviews-cancel.test.ts test/reviews-helpers.test.ts`

### S6. Reviews: shared ReviewService in the container, estimate reads
- Package / layer: server / composition root + reviews repository (phase a)
- ACs: server AC-8, AC-27, AC-28, AC-29, AC-30, AC-31; D-4a, D-4b, D-6
- Context:
  - AC-8: a run already `running` for the same PR and agent is reused, not duplicated (rule in `reviews/service.ts:139`). The check is serialized by the service's `startQueue`, so reviews and multi-agent must share one `ReviewService` (D-4a).
  - AC-27: the latest `done` run on this PR with the agent's current model and known duration and cost.
  - AC-28: else the last 10 `done` `local` runs with that model on any PR.
  - AC-30: ignore failed, cancelled, running and `ci` runs.
  - AC-26: "current model" means `agent_runs.model = agents.model`, ignoring the provider.
  - AC-31: the summary of the agent's latest review with `kind = 'review'` from a `done` run on this PR. A newer `kind = 'summary'` review is ignored.
  - Non-functional: at most 10 runs read per agent.
  - `server/INSIGHTS.md` 2026-12-13: no method name that clashes, with a different arity, with another port on the same class.
- Agent: implementer — Lane: server
- Files: `server/src/platform/container.ts`, `server/src/modules/reviews/routes.ts`, `server/src/modules/reviews/repository.ts`, `server/src/modules/reviews/repository/run.repo.ts`, `server/src/modules/reviews/repository/review.repo.ts`.
- Do:
  - `container.ts`: add a lazy `get reviewService(): ReviewService` built with exactly the deps object now in `reviews/routes.ts:37-54`, including the `intent` resolver.
  - `reviews/routes.ts`: use `const service = container.reviewService`.
  - `ReviewRepository` gets two methods. Each delegates to a function in `run.repo.ts` / `review.repo.ts` and returns plain objects (no rows).
    - `estimateRunsForAgent(workspaceId, agentId, model, prId, limit): Promise<{ thisPr: EstimateRunRow | null; recent: EstimateRunRow[] }>`, where `EstimateRunRow = { prId: string; status: string; source: 'local'|'ci'; model: string|null; durationMs: number; costUsd: number; ranAt: string }`. Both queries filter `status = 'done'`, `source = 'local'`, `model = $model`, and non-null `duration_ms` and `cost_usd`. `thisPr` is the newest such row on `prId`. `recent` is the newest `limit` rows on any PR, `ran_at desc`. Declare the return type in the repository file. multi-agent declares its own matching port type.
    - `latestReviewSummaries(workspaceId, prId, agentIds): Promise<{ agentId: string; summary: string | null }[]>`. For each agent, take the newest `reviews` row on that PR in the workspace with `kind = 'review'`, joined to `agent_runs` on `run_id` with `status = 'done'`. One query (`distinct on (agent_id)` or a window), `created_at desc`.
  - No behaviour change to any existing route.
- Tests: with the step — the existing `server/test/routes-smoke.test.ts` and reviews unit tests stay green. The new reads are exercised by S10 (it).
- Skills: onion-architecture, drizzle-orm-patterns, fastify-best-practices
- Depends on: S5
- Check: `scripts/check.sh server typecheck deps test -- test/routes-smoke.test.ts test/reviews-cancel.test.ts test/reviews-concurrency.test.ts`

### S7. multi-agent domain: columns, totals, estimates
- Package / layer: server / multi-agent domain (phase a)
- ACs: server AC-7, AC-11, AC-12, AC-16, AC-27, AC-28, AC-29, AC-30; D-2, D-6
- Context:
  - AC-7: launch the same agent once, keeping first-seen order.
  - AC-11: total cost = the sum of the known costs of `done` columns: 0.06, null (failed), 0.05 → 0.11; all null → null. Round to 10 decimals (`server/INSIGHTS.md` 2026-11-22).
  - AC-12: total duration = the max duration among ended columns (`done`, `failed`, `cancelled`): 8200, 7400, running → 8200; nothing ended → null.
  - AC-16 and D-2: a missing run, or a `done` run with no `review`-kind review, gives a `deleted` column.
  - AC-27: older 9.0 s and newer 8.2 s/$0.06 on the PR → 8200, 0.06, `this_pr`.
  - AC-28: 7.0/8.0/9.0 s and $0.04/0.05/0.06 → 8000, 0.05, sample 3. For an even count, the mean of the two middle values with ms rounded: 7001 + 8000 → 7501.
  - AC-29: none → nulls, `none`, 0.
  - AC-30: a failed run with a null cost, and a `ci` run, change nothing.
  - `domain-is-pure`: no clock, no I/O, no imports from other modules.
- Agent: implementer — Lane: server
- Files: `server/src/modules/multi-agent/domain.ts` (new), `server/src/modules/multi-agent/constants.ts` (new); new tests `server/test/multi-agent-domain.test.ts`, `server/test/multi-agent-estimate.test.ts`.
- Do:
  - `constants.ts`:
    - `MAX_AGENTS_PER_MULTI_RUN = 8`
    - `ESTIMATE_HISTORY_LIMIT = 10`
    - `ENDED_STATUSES = ['done','failed','cancelled'] as const`
    - `SEVERITY_RANK: Record<Severity, number> = { CRITICAL: 3, WARNING: 2, SUGGESTION: 1 }` (also used in phase b)
  - `domain.ts`:
    - `distinctIds(ids: string[]): string[]`
    - `columnStatus(run: { status: string | null } | undefined, hasReview: boolean): AgentColumnStatus`. `undefined` → `deleted`. `done` and `!hasReview` → `deleted`. `running`, `failed`, `cancelled` pass through. Any other value or null → `failed`.
    - `totalCost(columns: Pick<AgentColumn,'status'|'cost_usd'>[]): number | null`
    - `totalDuration(columns: Pick<AgentColumn,'status'|'duration_ms'>[]): number | null`
    - `median(values: number[]): number | null`
    - `estimateFor(input: { thisPr: EstimateRun | null; recent: EstimateRun[] }, current: { prId: string; model: string | null }): { duration_ms: number|null; cost_usd: number|null; basis: EstimateBasis; sample: number }`
    - `EstimateRun` is declared here, with the same fields as `EstimateRunRow`. `estimateFor` filters again: `done`, `local`, the current model, known values. `this_pr` → sample 1. `history` → the medians and the count of `recent` after the filter, capped at 10.
- Tests: with the step:
  - `multi-agent-domain.test.ts`: `distinctIds`, `columnStatus` (including both `deleted` cases), `totalCost`, `totalDuration`, with the Context numbers.
  - `multi-agent-estimate.test.ts`: `median` odd, even and 7001/8000 → 7501; `estimateFor` covering `this_pr`, `history`, `none`, and the ignored failed and ci runs.
- Skills: onion-architecture
- Depends on: S6
- Check: `scripts/check.sh server typecheck deps test -- test/multi-agent-domain.test.ts test/multi-agent-estimate.test.ts`

### S8. multi-agent ports, repository, service
- Package / layer: server / multi-agent application + infrastructure (phase a)
- ACs: server AC-1, AC-2, AC-4, AC-5, AC-7, AC-8, AC-9, AC-10, AC-11, AC-12, AC-13, AC-14, AC-15, AC-16, AC-17, AC-26, AC-31; D-2
- Context:
  - AC-1: answer with the multi-run id and the runs before any agent finishes.
  - AC-2: runs go through the existing review execution.
  - AC-5: an unknown agent id → 404, and no `multi_agent_runs` or `agent_runs` row.
  - AC-7: dedupe.
  - AC-8: reuse a running run (inside `runReview`).
  - AC-9: disabled agents run.
  - AC-10: columns in request order.
  - AC-13: an unknown or other-workspace id → 404.
  - AC-14: the newest multi-run of a PR, 404 when none (also 404 for an unknown PR).
  - AC-15: the stored agent name.
  - AC-16 and D-2: `deleted` columns with no findings.
  - AC-17: findings keep `review_id`; the column carries `run_id` and `agent_id`.
  - AC-26: estimates per agent, no model call.
  - AC-31: `last_summary`.
  - Modules interact only through ports wired in the container (`onion-architecture`). The service must not import `modules/reviews/**`.
- Agent: implementer — Lane: server
- Files (new): `server/src/modules/multi-agent/ports.ts`, `server/src/modules/multi-agent/repository.ts`, `server/src/modules/multi-agent/service.ts`, `server/src/modules/multi-agent/index.ts`; new test `server/test/multi-agent-service.test.ts`.
- Do:
  - `ports.ts`:
    - `MultiRunStore { create(input: { workspaceId; prId; links: { runId; agentId; agentName; position }[] }): Promise<{ id: string; ranAt: string }>; getById(workspaceId, id): Promise<StoredMultiRun | undefined>; latestForPull(workspaceId, prId): Promise<StoredMultiRun | undefined> }`, with `StoredMultiRun = { id; prId; ranAt; links: { runId; agentId; agentName; position }[] }` (links ordered by position)
    - `RunStarter = (workspaceId, prId, agents: Agent[], log?: Logger) => Promise<{ runs: ReviewRunTarget[] }>`
    - `RunReader { listRunsForPull(workspaceId, prId): Promise<RunSummary[]>; reviewsForPull(prId): Promise<ReviewRecord[]> }`
    - `EstimateReader { estimateRunsForAgent(...); latestReviewSummaries(...) }`, matching S6
    - `AgentDirectory { list(workspaceId): Promise<Agent[]> }`
    - `PullLookup { getById(workspaceId, id): Promise<{ id: string; number: number; title: string } | undefined> }`
    - `Logger`
  - `repository.ts` `MultiAgentRepository implements MultiRunStore`. `create` inserts the parent and the links in one transaction. The reads are workspace-scoped through the parent row and return links ordered by `position`. Mappers are private.
  - `service.ts` `MultiAgentService` (constructor `deps: { store; startRuns; runs; estimates; agents; pulls }`):
    - `launch(workspaceId, prId, agentIds, log)`:
      1. PR via `pulls` (404).
      2. `distinctIds`.
      3. `agents.list` once. Any id missing → `NotFoundError('Agent not found')` before any write. Disabled agents are allowed.
      4. `startRuns`.
      5. `store.create` with links in request order, `agentName` taken from the run target.
      6. Return `{ multi_agent_run_id, runs }`.
    - `read(workspaceId, id)` → 404 if missing. `readLatest(workspaceId, prId)` → 404 if the PR or the multi-run is missing. Both build a `MultiAgentRun` through a private `assemble(stored)`:
      1. Load the PR, `runs.listRunsForPull` and `runs.reviewsForPull`.
      2. Per link, match the run by id and the review by `run_id` with `kind === 'review'`.
      3. Set `status = columnStatus(...)`. A `deleted` column has empty findings and null verdict, score and summary.
      4. Duration, cost and error come from the run; verdict, score, summary and findings from the review.
      5. Set the totals from the domain and `agent_count = links.length`.
      6. `groups: []` until S20.
    - `estimates(workspaceId, prId, agentIds)`:
      1. PR via `pulls` (404).
      2. `agents.list` filtered to the requested ids (unknown ids are omitted).
      3. Per agent, `estimateRunsForAgent(ws, id, agent.model, prId, ESTIMATE_HISTORY_LIMIT)` → `estimateFor`.
      4. One `latestReviewSummaries` call.
      5. Return `AgentEstimate[]` in request order.
  - `index.ts`: `export type { MultiAgentService } from './service.js';`.
- Tests: with the step — `server/test/multi-agent-service.test.ts` with in-memory fakes. Cases:
  - duplicates → one run (AC-7)
  - a disabled agent runs (AC-9)
  - an unknown agent → `NotFoundError` and `startRuns`/`create` never called (AC-5)
  - column order = request order (AC-10)
  - a deleted run → a `deleted` column with its stored name (AC-15, AC-16)
  - a done run whose review was deleted → `deleted` (D-2)
  - totals (AC-11, AC-12)
- Skills: onion-architecture, drizzle-orm-patterns
- Depends on: S4, S6, S7
- Check: `scripts/check.sh server typecheck deps test -- test/multi-agent-service.test.ts`

### S9. multi-agent routes and registration
- Package / layer: server / routes + module registry (phase a)
- ACs: server AC-1, AC-5, AC-6, AC-10, AC-13, AC-14, AC-26; spec edge case (rate limit 10/min)
- Context:
  - Routes:
    - `POST /pulls/:id/multi-agent-runs` `{ agent_ids }` → `MultiAgentRunStarted` (200), rate limit 10 per minute as `POST /pulls/:id/review`
    - `GET /multi-agent-runs/:id` → `MultiAgentRun`
    - `GET /pulls/:id/multi-agent-runs/latest` → `MultiAgentRun`
    - `GET /agents/estimates?agent_ids=…&pr_id=…` → `AgentEstimate[]`
  - AC-6: an empty list, more than 32 raw entries, more than 8 distinct, or a non-UUID → 422 `validation_error`, no rows.
  - AC-26: a list outside 1–50 or a non-UUID → 422.
  - The handler is `getContext` → one service call → return. A static `/agents/estimates` must win over the agents module's `/agents/:id` (Fastify matches static segments first).
- Agent: implementer — Lane: server
- Files: `server/src/modules/multi-agent/routes.ts` (new), `server/src/modules/index.ts`; new test `server/test/multi-agent-routes.test.ts`.
- Do:
  - At the top of the plugin, build `new MultiAgentService({ store: new MultiAgentRepository(container.db), startRuns: (ws, pr, agents, log) => container.reviewService.runReview(ws, pr, agents, log), runs: container.reviewRepo, estimates: container.reviewRepo, agents: container.agentsRepo, pulls: container.pullStore })`.
  - The launch body is `z.preprocess((b) => b ?? {}, MultiAgentRunRequest)`.
  - Params use `IdParams` from `_shared/schemas.js`. The query uses `querystring: AgentEstimatesQuery`. Response schemas are the contracts.
  - Register `multiAgent` in `modules/index.ts`.
- Tests: with the step — `server/test/multi-agent-routes.test.ts`, `buildApp({ overrides })` + `app.inject` with a stub DB as the existing route unit tests do. Cases:
  - `agent_ids: []`, 9 distinct, 33 entries, `"abc"`, and a missing body → 422 `validation_error`
  - `GET /agents/estimates` without `pr_id`, and with 51 ids → 422 (also proves the route is matched, not `/agents/:id`)
- Skills: onion-architecture, fastify-best-practices, zod, security
- Depends on: S8
- Check: `scripts/check.sh server typecheck deps test -- test/multi-agent-routes.test.ts test/routes-smoke.test.ts` · from `server/`: `grep -rnE "container\.db|\.db\.(select|insert|update|delete|query|execute)" src/modules --include='routes.ts' | grep -v "Repository("` prints nothing

### S10. Integration tests: launch, read, latest, estimates
- Package / layer: server / integration tests (phase a)
- ACs: server AC-1, AC-2, AC-5, AC-6, AC-8, AC-10, AC-13, AC-14, AC-15, AC-16, AC-17, AC-26, AC-27, AC-28, AC-29, AC-31; D-2
- Context:
  - AC-1: a fake LLM that blocks; the POST returns 200 with `multi_agent_run_id` and N `run_id`s while every run is `running`.
  - AC-2: after completion, `GET /pulls/:id/runs` lists each run `done` and `GET /runs/:id/trace` is 200.
  - AC-5: count `multi_agent_runs` and `agent_runs` before and after an unknown id.
  - AC-6: no rows after each 422 case.
  - AC-8: start A alone, then A + B → the same A run id.
  - AC-10: column order and fields.
  - AC-13: an id from workspace B read as workspace A → 404.
  - AC-14: two multi-runs → the newer; none → 404.
  - AC-15: delete the agent → the column keeps its name.
  - AC-16: `DELETE /runs/:id` on one column and `DELETE /reviews/:id` on another → both `deleted`. The group takes are asserted in S20.
  - AC-17: each finding's review has the column's `run_id` and `agent_id`.
  - AC-26: three bases; 51 ids → 422.
  - AC-27: older 9.0 s vs newer 8.2 s/$0.06 → 8200/0.06.
  - AC-28: 7/8/9 s → 8000/0.05, sample 3.
  - AC-29: a new agent, and an agent whose only runs used an older model → nulls.
  - AC-31: a seeded `review` summary on the PR → returned; a newer `kind = 'summary'` review is ignored; another PR → null.
  - Use `test/helpers/pg.ts` and `waitForPrRuns` (`test/helpers/runs.ts`). The files must be named `*.it.test.ts`.
- Agent: implementer — Lane: server
- Files (new): `server/test/multi-agent.it.test.ts`, `server/test/multi-agent-estimates.it.test.ts`.
- Do: write the two files with the LLM, GitHub and git mocks from `src/adapters/mocks.ts`. Build agents, PRs and runs through the repositories or with direct inserts as the existing `reviews.it.test.ts` does. To show "running" for AC-1, use a blocking fake LLM that the test releases.
- Tests: these are the tests.
- Skills: onion-architecture, drizzle-orm-patterns
- Depends on: S9
- Check: `scripts/check.sh server typecheck` · `scripts/check.sh server it -- test/multi-agent.it.test.ts test/multi-agent-estimates.it.test.ts` (needs Docker; if the implementer has none, the main session runs it)

### S19. multi-agent domain: groupFindings (phase b)
- Package / layer: server / multi-agent domain
- ACs: server AC-16 (takes), AC-18, AC-19, AC-20, AC-21, AC-22, AC-23, AC-24, AC-25 (unit part); D-2
- Context:
  - AC-18: findings of `done` columns join a group when the file path is the same and the inclusive ranges overlap; groups are transitive. Ranges 10–12, 12–15, 20–20 in one file → two groups; the same lines in another file → a separate group.
  - AC-19: one take per column, in column order, kinds `flagged` (with the most severe finding's severity and the finding ids), `not_flagged`, `failed`, `cancelled`, `running`, `deleted`.
  - AC-16 / D-2: a `deleted` column's take is `deleted` in every group, never `not_flagged`.
  - AC-20: no note field.
  - AC-21: a dismissed finding still counts as `flagged`, marked `dismissed: true`.
  - AC-22: conflict when any `done` take is `not_flagged` or the flagged severities differ. All WARNING → no conflict; WARNING + CRITICAL → conflict; one not_flagged → conflict; a one-column run → never a conflict.
  - AC-23: the title is the most severe finding's, ties broken by higher confidence, then column order; `line` = the smallest start.
  - AC-24: conflicts first, then most severe, then file path, then line.
  - AC-25: the grouping function has no LLM input.
  - `server/INSIGHTS.md` 2026-12-06: the copied `overlaps` needs a guard test against `eval/domain.ts` `overlaps`.
  - `SEVERITY_RANK` is in `multi-agent/constants.ts` (S7).
- Agent: implementer — Lane: server
- Files: `server/src/modules/multi-agent/domain.ts`; new test `server/test/multi-agent-grouping.test.ts`.
- Do:
  - Add `overlaps(a: {file; start_line; end_line?}, b)`, a copy of `eval/domain.ts:40` with a comment naming the source and the guard test.
  - Add `groupFindings(columns: AgentColumn[]): Conflict[]`:
    1. Collect the findings of `done` columns with their column index.
    2. Union-find over pairs on the same file with `overlaps`.
    3. Build each group's takes per column. A non-`done` column's take kind is its status.
    4. Compute `severity`, `title`, `line` and `conflict`.
    5. Sort by conflict desc, severity rank desc, file asc, line asc.
  - Pure, deterministic, no clock.
- Tests: with the step — `server/test/multi-agent-grouping.test.ts`:
  - one case per Context bullet (AC-16 takes, AC-18–AC-24)
  - a pure-input case for AC-25
  - the guard: the copy equals `eval/domain.ts` `overlaps` on a table of cases (the test may import both)
- Skills: onion-architecture
- Depends on: S10 (end of phase a in this lane)
- Check: `scripts/check.sh server typecheck deps test -- test/multi-agent-grouping.test.ts test/multi-agent-domain.test.ts`

### S20. multi-agent read: groups in the response (phase b)
- Package / layer: server / multi-agent service + it test
- ACs: server AC-16 (takes), AC-18, AC-25
- Context:
  - AC-25: groups are computed from stored findings at read time with no model call; reading twice gives equal groups.
  - AC-16: after one `DELETE /runs/:id` and one `DELETE /reviews/:id`, both agents' takes are `deleted` in every group.
- Agent: implementer — Lane: server
- Files: `server/src/modules/multi-agent/service.ts`, `server/test/multi-agent-service.test.ts`, `server/test/multi-agent.it.test.ts`.
- Do: in `assemble`, set `groups: groupFindings(columns)`. No new port.
- Tests: with the step:
  - service unit: a two-column fake read returns groups.
  - it: a seeded three-run multi-run with overlapping findings returns one group with three takes, and two reads are deep-equal (AC-25). After both deletions, both agents' takes are `deleted` in every group (AC-16).
- Skills: onion-architecture
- Depends on: S19
- Check: `scripts/check.sh server typecheck deps test -- test/multi-agent-service.test.ts` · `scripts/check.sh server it -- test/multi-agent.it.test.ts` (Docker; main session if needed)

### S11. Client: move FindingCard, RunTraceDrawer and formatTokenPair
- Package / layer: client / shared components (phase a; no behaviour change)
- ACs: client AC-32 (enabler); enabler for client AC-28, which is built and checked in S17b
- Context:
  - The finding card and `RunTraceDrawer` serve two routes after M7, so they move to `src/components/`: a move with tests and every import, no copy, no re-export at the old path (`frontend-architecture`).
  - `RunTraceDrawer/helpers.ts:4` imports `formatTokenPair` from `app/repos/[repoId]/pulls/helpers.ts:65`, which `src/components` may not import, so it moves to `src/lib/token-pair.ts` together with its cases.
  - `RunTraceDrawer` is a default export; keep it as it is.
  - D-7: the drawer's content and behaviour do not change. Only import paths inside it change.
- Agent: implementer — Lane: client
- Files:
  - `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingCard/**` → `client/src/components/finding-card/**`
  - `…/_components/RunTraceDrawer/**` (including `_components/`) → `client/src/components/run-trace-drawer/**`
  - `formatTokenPair` (+ its cases from `pulls/helpers.test.ts`) → `client/src/lib/token-pair.ts` + `token-pair.test.ts`
  - importers to update: `FindingsPanel.tsx`, `DiffFindingCard.tsx`, `DiffTab.tsx`, `pulls/[number]/page.tsx`, `page.test.tsx`, `pulls/_components/RunCostBadge/RunCostBadge.tsx`, and anything else `git grep` finds
- Do:
  - `git mv` the folders.
  - Rewrite the relative climbs to `@/lib/...`.
  - Keep the folder `index.ts` exports.
  - Nothing else changes.
- Tests: with the step — the moved `FindingCard.test.tsx`, `RunTraceDrawer.test.tsx`, `helpers.test.ts` and `token-pair.test.ts` stay green unchanged except for import paths.
- Skills: frontend-architecture, react-testing-library
- Depends on: S1
- Check: `scripts/check.sh client typecheck lint test -- FindingCard RunTraceDrawer token-pair RunCostBadge FindingsPanel DiffTab` · from `client/`: frontend-architecture greps 2 and 3 add no line · `git diff -M --stat` shows the drawer files as renames with only import lines changed

### S12. Client: multi-agent hooks, query keys, run-limit and estimate helpers
- Package / layer: client / lib + hooks (phase a)
- ACs: client AC-3, AC-4 (+ D-5), AC-11, AC-14, AC-15, AC-16, AC-25, AC-34, AC-36
- Context:
  - AC-4 + D-5: the launch invalidates the PR's runs so the existing run status shows them. After a launch the latest read is refetched. The "Open in Multi-Agent Review" link reads `GET /pulls/:id/multi-agent-runs/latest`, and a 404 means no link.
  - AC-25: poll the multi-run read no more often than every 4 s while a column is `running`, and stop otherwise.
  - AC-34: finding actions invalidate the PR's reviews and every multi-run read.
  - AC-11: an estimate reads "8.2s · $0.06", or null when there is none.
  - AC-14: 8.2/7.4/6.9/7.1 s and 0.06/0.05/0.04/0.05 → longest "8.2", sum "$0.20".
  - AC-15: one null of four → longest "8.2", sum "$0.15", missing 1.
  - AC-3: more than 8 is over the limit.
  - Non-functional: a failed estimate read leaves the estimate blank.
  - `client/INSIGHTS.md` 2026-12-13: when polling, count `isError` as ended.
  - Queries do not toast on 4xx (`error-policy.ts`).
  - Helpers return values, never text (`frontend-architecture`).
- Agent: implementer — Lane: client
- Files: `client/src/lib/hooks/multi-agent.ts` (new), `client/src/lib/hooks/query-keys.ts`, `client/src/lib/hooks/reviews.ts`, `client/src/lib/hooks/index.ts`, `client/src/lib/multi-agent-run.ts` (new), `client/src/lib/format-cost.ts`; new tests `client/src/lib/hooks/multi-agent.test.tsx`, `client/src/lib/multi-agent-run.test.ts`, plus cases in the existing `client/src/lib/format-cost.test.ts`.
- Do:
  - `query-keys.ts`: `multiAgentRunAll: () => ["multi-agent-run"]`, `multiAgentRun: (id) => ["multi-agent-run", id]`, `multiAgentLatest: (prId) => ["multi-agent-run", "latest", prId]`, `agentEstimates: (prId, ids: string) => ["agent-estimates", prId, ids]`.
  - `reviews.ts`: export `invalidatePrRuns`. `useFindingAction.onSuccess` also invalidates `multiAgentRunAll()`.
  - `multi-agent.ts`:
    - `useMultiAgentRun(id)`, with `refetchInterval` 4000 while `data?.columns.some(c => c.status === 'running')`, else false
    - `useLatestMultiAgentRun(prId)`: the queryFn maps an `ApiError` with status 404 to `null`
    - `useAgentEstimates(prId, agentIds)`: enabled when both are set; the key uses the sorted ids joined by `,`; the query string is `?pr_id=&agent_ids=a,b`
    - `useLaunchMultiAgentRun()`: `POST /pulls/:prId/multi-agent-runs` `{ agent_ids }`; on success `invalidatePrRuns(qc, prId)` and invalidate `multiAgentLatest(prId)`; callers pass `meta` when they show the error inline
  - `src/lib/multi-agent-run.ts`:
    - `MAX_AGENTS_PER_RUN = 8`
    - `isOverAgentLimit(n)`
    - `estimateParts(e: AgentEstimate | undefined): { seconds: string; cost: string } | null` (seconds to one decimal; cost through `formatUsd2`)
    - `totalEstimate(es: (AgentEstimate|undefined)[]): { longest: string; cost: string; missing: number } | null` (null when nothing is chosen)
  - `src/lib/format-cost.ts`: `formatUsd2(usd)` → "$0.06" / "$0.20", beside `formatCost`.
- Tests: with the step:
  - `multi-agent-run.test.ts`: `isOverAgentLimit` 0/8/9, `estimateParts`, and `totalEstimate` for the AC-14 and AC-15 numbers.
  - `format-cost.test.ts`: cases for `formatUsd2`.
  - `multi-agent.test.tsx` with `renderWithProviders`/`mockApi` (`client/src/test/render.tsx`): the launch posts the exact body and refetches latest; latest 404 → `null`; the read polls while running and stops when done (fake timers); the finding action invalidates the multi-run key.
- Skills: frontend-architecture, react-best-practices, react-testing-library
- Depends on: S11
- Check: `scripts/check.sh client typecheck lint test -- multi-agent-run multi-agent.test format-cost reviews.test`

### S13. Client: PR page agent picker (replaces RunReviewDropdown)
- Package / layer: client / PR page component (phase a)
- ACs: client AC-1, AC-2, AC-3, AC-4 (+ D-5), AC-5, AC-6, AC-7
- Context:
  - AC-1: list every workspace agent with a checkbox, its model, a "disabled" hint, and its estimate.
  - AC-2: the enabled agents are checked on open.
  - AC-3: "Run (N)", disabled at 0 or > 8, with "Up to 8 agents per run" when > 8.
  - AC-4 (amended): one `POST /pulls/:id/multi-agent-runs` with the checked ids; stay on the PR page; the new runs appear in the existing run status. While the PR has a multi-run, show an "Open in Multi-Agent Review" link to `/repos/:repoId/multi-agent/<id from latest>`. A 404 from latest means no link. The link survives a reload.
  - AC-5: reuse `runReview.agentsLoading`, `agentsError`, `noAgents`.
  - AC-6: `warnMerged` shows `runReview.mergedWarning` and still allows a run.
  - AC-7: Tab moves between checkboxes, Space toggles, Escape closes and returns focus to the trigger.
  - `Dropdown` cannot multi-select (`client/INSIGHTS.md` 2026-11-23), so this is a local popover. The header is sticky; the panel is a DOM child of the trigger wrapper.
- Agent: implementer — Lane: client
- Files:
  - new `client/src/app/repos/[repoId]/pulls/[number]/_components/AgentPicker/{AgentPicker.tsx, helpers.ts, helpers.test.ts, constants.ts, styles.ts, index.ts, AgentPicker.test.tsx}`
  - changed `…/_components/PrDetailHeader/PrDetailHeader.tsx` (and its test, if it asserts the dropdown)
  - deleted `…/_components/RunReviewDropdown/**`
  - `client/messages/en/prReview.json`
- Do:
  - `helpers.ts`:
    - `initialChecked(agents: Agent[]): string[]` (the enabled ids, in list order)
    - `pickerRunState(n): { count: number; disabled: boolean; overLimit: boolean }`
  - `AgentPicker({ prId, repoId, warnMerged, onRunStart, onRunSettled })` keeps the props `RunReviewDropdown` had.
  - It uses `useAgents`, `useAgentEstimates(prId, allIds)`, `useLaunchMultiAgentRun` and `useLatestMultiAgentRun(prId)`. Checked state starts from `initialChecked` when the popover opens.
  - Each row is a labelled checkbox: name, model, the `disabled` hint, and the estimate, or `prReview.agentPicker.noHistory`.
  - The latest link sits beside the trigger.
  - New keys go under `prReview.agentPicker.*` (`trigger` "Pick agents to run", `run` "Run ({count})", `overLimit` "Up to 8 agents per run", `disabledHint`, `estimate` "{seconds}s · {cost}", `noHistory`, `openLatest` "Open in Multi-Agent Review").
  - Remove the `RunReviewDropdown` keys that nothing uses any more, but keep `runReview.*` state keys.
  - Update `pulls/[number]/page.tsx`'s header comment.
- Tests: with the step:
  - `AgentPicker/helpers.test.ts`: `initialChecked` (two of three), `pickerRunState` 0/2/9.
  - `AgentPicker.test.tsx` (`renderWithProviders`, `mockApi`; await an agent row before clicking — `client/INSIGHTS.md` 2026-12-13). Cases:
    - rows, hint and estimate (AC-1)
    - two of three checked (AC-2)
    - the hint at 9 (AC-3)
    - one POST with the ids, latest refetched, the link href carrying the returned id; a fresh render with a latest multi-run shows the link; a latest 404 shows none (AC-4/D-5)
    - three state messages (AC-5)
    - the merged warning with the button enabled (AC-6)
    - Tab, Space, Escape and the focus target (AC-7)
- Skills: frontend-architecture, next-best-practices, react-best-practices, react-testing-library
- Depends on: S12
- Check: `scripts/check.sh client typecheck lint test -- AgentPicker PrDetailHeader page.test`

### S14. Client: sidebar item "Multi-Agent Review"
- Package / layer: client / app shell (phase a)
- ACs: client AC-9
- Context:
  - AC-9: the sidebar has a "Multi-Agent Review" item linking to `/repos/:repoId/multi-agent`, marked current on every `/repos/:repoId/multi-agent…` page.
  - The nav `key` must equal `activeKeyFor` → `"multi-agent"` (`client/INSIGHTS.md` 2026-12-13).
  - The icon must exist in `src/vendor/ui/icons.tsx` (`Layers` does).
  - This is the one agreed `vendor/ui` change.
- Agent: implementer — Lane: client
- Files: `client/src/vendor/ui/nav.ts`, `client/src/components/app-shell/Sidebar.test.tsx`.
- Do: add `{ key: "multi-agent", label: "Multi-Agent Review", icon: "Layers", href: "/repos/:repoId/multi-agent" }` to the `WORKSPACE` group after `pulls`. No other `vendor/ui` edit.
- Tests: with the step — `Sidebar.test.tsx`: href and `aria-current="page"` on `/repos/r1/multi-agent/x`.
- Skills: frontend-architecture, react-testing-library
- Depends on: S13 (lane order only)
- Check: `scripts/check.sh client typecheck test -- Sidebar`

### S15. Client: Configure run page
- Package / layer: client / route `/repos/[repoId]/multi-agent` (phase a)
- ACs: client AC-8, AC-10, AC-11, AC-12, AC-13, AC-14, AC-15, AC-16, AC-17, AC-18, AC-19, AC-20, AC-24 (card)
- Context:
  - AC-8: a PR selector of the repo's open PRs as "#number · title" (`runs.page.prItem` exists).
  - AC-10: no PR → "Pick a pull request first" in the agents step, and a disabled "Select agents" button.
  - AC-11: a checkbox card per agent with the name, the latest summary on this PR (`last_summary`, else the description) and the estimate "8.2s · $0.06" or "no past runs"; enabled agents are checked.
  - AC-12: "Select all" ↔ "Clear all".
  - AC-13: "Run multi-agent review (N)" for 2–8, "Run 1 agent" for 1, "Select agents" (disabled) for 0, disabled with "Up to 8 agents per run" for > 8.
  - AC-14: "≈ {longest}s · ${sum} · parallel fan-out". AC-15: "≈ {longest}s · ${sum}+ · {k} agent(s) without history".
  - AC-16: a pending button ignores presses → one POST.
  - AC-17: success → `router.push('/repos/:repoId/multi-agent/:id')`.
  - AC-18: 404, 422, 429 or a network error → an inline error; stay on the page and keep the selection (mutation `meta: { errorUi: "inline" }`).
  - AC-19: no agents → `runs.page.noAgents` with "Go to Agents".
  - AC-20: preselection from `?pr=<prId>&agents=<id,…>`.
  - AC-24 (accepted reading): a checked card shows the palette entry of its position among the checked agents in list order; palette by position 0–8, wrapping after the last of 8 entries.
  - A failed estimate read leaves the estimate blank and the button usable.
  - `useSearchParams` → a `<Suspense>` boundary in `page.tsx` (`next-best-practices`).
- Agent: implementer — Lane: client
- Files (new):
  - `client/src/app/repos/[repoId]/multi-agent/page.tsx`
  - `…/multi-agent/{constants.ts, helpers.ts, helpers.test.ts, styles.ts}` (route-shared palette)
  - `…/multi-agent/_components/ConfigureRun/{ConfigureRun.tsx, helpers.ts, helpers.test.ts, constants.ts, styles.ts, index.ts, ConfigureRun.test.tsx}`
  - `…/multi-agent/_components/AgentPickCard/{AgentPickCard.tsx, styles.ts, index.ts}`

  Changed: `client/messages/en/runs.json` (`page.*`).
- Do:
  - `multi-agent/constants.ts`: `AGENT_PALETTE`, 8 entries of `{ color: CSS var; icon: IconName }`.
  - `multi-agent/helpers.ts`: `agentPalette(position)` (wraps), `paletteByAgent(orderedCheckedIds): Map<string, number>`.
  - `ConfigureRun/helpers.ts`:
    - `runButtonState(n): { key: 'runMany'|'runOne'|'selectAgents'; count: number; disabled: boolean; overLimit: boolean }`
    - `openPulls(pulls)` (state `open` only)
    - `parsePreselection(params: URLSearchParams): { prId: string|null; agentIds: string[]|null }`
    - `toggleAll(allIds, checked): { next: string[]; label: 'selectAll'|'clearAll' }`
  - `page.tsx` is thin: `PageShell` with the crumb `runs.page.crumb`, and `<Suspense><ConfigureRun repoId /></Suspense>`.
  - `ConfigureRun` uses `usePulls(repoId)` → `openPulls`, `useAgents`, `useAgentEstimates(prId, allIds)`, `useLaunchMultiAgentRun` and `totalEstimate`. It keeps the PR id and the checked ids in state, seeded once from `parsePreselection`. Sent ids are the checked ids in agent-list order.
  - New `runs.page.*` keys: `pickPrFirst`, `selectAgents`, `runOne`, `runMany`, `overLimit`, `selectAll`, `clearAll`, `noHistory`, `estimateTotal` "≈ {longest}s · {cost} · parallel fan-out", `estimatePartial` "≈ {longest}s · {cost}+ · {missing, plural, one {# agent} other {# agents}} without history", `launchError`.
- Tests: with the step:
  - `multi-agent/helpers.test.ts`: `agentPalette` 0–8 (wraps), `paletteByAgent`.
  - `ConfigureRun/helpers.test.ts`: `runButtonState` 0/1/4/9, `openPulls`, `parsePreselection`, `toggleAll`.
  - `ConfigureRun.test.tsx`:
    - open PRs only (AC-8)
    - the empty state and the disabled button (AC-10)
    - card texts and checked state (AC-11)
    - Select all / Clear all (AC-12)
    - two clicks while pending → one POST (AC-16)
    - a push with the returned id (AC-17; mock `next/navigation`)
    - 429 → an inline message, boxes unchanged (AC-18)
    - empty agents (AC-19)
    - `?pr=&agents=` → preselected (AC-20)
    - the total line text (AC-14, AC-15)
- Skills: frontend-architecture, next-best-practices, react-best-practices, react-testing-library
- Depends on: S14
- Check: `scripts/check.sh client typecheck lint test -- ConfigureRun multi-agent/helpers`

### S16. Client: results page — header, Columns view, live states
- Package / layer: client / route `/repos/[repoId]/multi-agent/[multiRunId]` (phase a)
- ACs: client AC-20 (link), AC-21, AC-22, AC-23, AC-24, AC-25, AC-26, AC-27, AC-29, AC-30, AC-35, AC-36
- Context:
  - AC-21: "#number title", "N selected agents · parallel", and the meta "N agents · parallel · {longest}s total · ${sum}" from the server totals. Replace `runs.page.meta` "fan-out via p-queue" with "parallel"; no "worktrees".
  - AC-22: a Columns / Tabs switch (`aria-pressed`) that opens in Columns, with `?view=` and `?agent=` (`router.replace`), so a reload keeps both.
  - AC-23: a column per agent in order; header with name, status, "duration · cost" and score; footer with "View trace" and "N findings".
  - AC-24: palette by column position (`agentPalette` from the route folder, S15).
  - AC-25: running → a "running" text and a progress placeholder, switching to the result within 5 s (4 s poll).
  - AC-26: "failed" with the error, "cancelled", "run deleted" (also for D-2); no score.
  - AC-27: at most 5 most severe findings (icon, title, file:line), then "+N more" → Tabs on that agent.
  - AC-29: "No findings".
  - AC-30: more than 5 agents → horizontal scroll, min column width 220 px (manual check).
  - AC-31 (used in S17): score tone ok ≥ 70, warn ≥ 50, critical below.
  - AC-35: 404 → not-found with a link to Configure run.
  - AC-36: a loading state; an error with retry (`refetch`).
  - AC-20: a "Configure run" link to `/repos/:repoId/multi-agent?pr=<pr_id>&agents=<column agent ids>`.
  - "View trace" (AC-28): this step renders the footer button, shown when `canViewTrace(column)`, and calls an `onViewTrace(column)` prop. The drawer itself is mounted in S17b.
- Agent: implementer — Lane: client
- Files (new):
  - `client/src/app/repos/[repoId]/multi-agent/[multiRunId]/page.tsx`
  - `…/[multiRunId]/{helpers.ts, helpers.test.ts, constants.ts, styles.ts}`
  - `…/[multiRunId]/_components/MultiRunResults/{MultiRunResults.tsx, styles.ts, index.ts, MultiRunResults.test.tsx}`
  - `…/[multiRunId]/_components/ColumnsView/{ColumnsView.tsx, styles.ts, index.ts}`
  - `…/[multiRunId]/_components/AgentColumnCard/{AgentColumnCard.tsx, styles.ts, index.ts, AgentColumnCard.test.tsx}`

  Changed: `client/messages/en/runs.json`.
- Do:
  - `[multiRunId]/helpers.ts`:
    - `columnFindings(findings: FindingRecord[], max = 5): { shown: FindingRecord[]; more: number }` (CRITICAL > WARNING > SUGGESTION, then start line)
    - `scoreTone(score: number|null): 'ok'|'warn'|'critical'|null`
    - `parseView(params): { view: 'columns'|'tabs'; agentId: string|null; findingId: string|null }`
    - `anyRunning(columns): boolean`
    - `canViewTrace(column): boolean` (false only for a `deleted` column whose run no longer exists: `status === 'deleted'` and no duration and no error; document the rule in a comment)
  - Thresholds go in `[multiRunId]/constants.ts`.
  - `page.tsx` is thin with `<Suspense>`.
  - `MultiRunResults` calls `useMultiAgentRun(id)`. On `ApiError` 404 it renders the not-found state; while loading, a loading state; on other errors, an error with retry. It manages the URL view state via `parseView`. It passes `onViewTrace` down as a slot that S17b fills.
  - Look for an existing severity map in `src/components/finding-card/constants.ts` (`SEV_COLOR`) before adding one. A second consumer means moving it to `src/lib/severity.ts` with its test.
  - The Tabs body is a placeholder slot filled in S17.
- Tests: with the step:
  - `[multiRunId]/helpers.test.ts`: `columnFindings` (7 → 5 + 2, order), `scoreTone` 70/69/50/49, `parseView`, `anyRunning`, `canViewTrace`.
  - `MultiRunResults.test.tsx`:
    - header and meta texts (AC-21)
    - the URL round trip (AC-22)
    - order and header texts, and a "View trace" button in each viewable column (AC-23)
    - running → done with fake timers (AC-25)
    - 7 findings → 5 and "+2 more", click → `?view=tabs&agent=` (AC-27)
    - 404 (AC-35)
    - pending and 500 with retry (AC-36)
    - the Configure link href (AC-20)
  - `AgentColumnCard.test.tsx`: failed with "Missing API key", run deleted (AC-26); "No findings" (AC-29).
- Skills: frontend-architecture, next-best-practices, react-best-practices, react-testing-library
- Depends on: S15
- Check: `scripts/check.sh client typecheck lint test -- MultiRunResults AgentColumnCard multiRunId`

### S17. Client: Tabs view, finding actions, Learn button
- Package / layer: client / results page + shared finding card (phase a)
- ACs: client AC-31, AC-32, AC-33, AC-34
- Context:
  - AC-31: one tab per agent with its name and score, toned by `scoreTone`; a running tab shows its status instead.
  - AC-32: the selected tab shows the agent card (score, name, summary, "View trace", "duration · cost") and the findings as expandable cards with rationale, confidence, suggested fix, Accept, Dismiss and Turn into eval case, as on the PR page.
  - AC-33: on the results page the card shows a disabled "Learn" with the hint "Coming soon" and no "Reply to author".
  - AC-34: accept or dismiss calls the existing action (`useFindingAction` with the multi-run's `pr_id`), shows the state, and invalidates the PR's reviews and the multi-run read.
  - `?finding=<id>` opens that card expanded (used by S21).
  - Summaries go through the existing `Markdown` primitive; nothing as HTML.
  - The agent card's "View trace" calls the same `onViewTrace(column)` prop as the columns; the drawer is S17b.
- Agent: implementer — Lane: client
- Files: new `…/[multiRunId]/_components/TabsView/{TabsView.tsx, styles.ts, index.ts, TabsView.test.tsx}`; changed `…/MultiRunResults/MultiRunResults.tsx`, `client/src/components/finding-card/{FindingCard.tsx, FindingCard.test.tsx}`, `client/messages/en/prReview.json`.
- Do:
  - `FindingCard` gains an optional `showLearn?: boolean`. When true it renders a disabled `Button` "Learn" with the `title`/hint `prReview.finding.learnSoon` ("Coming soon"). The default is false, so the PR page is unchanged.
  - `TabsView` takes `columns`, `selectedAgentId`, `expandedFindingId`, `onSelect` and `onViewTrace`, and passes `defaultExpanded={f.id === expandedFindingId}`, `onAction` (through `useFindingAction` in `MultiRunResults`), `repoFullName` and `headSha` where available.
- Tests: with the step:
  - `TabsView.test.tsx`:
    - tab names and score text, running tab text (AC-31)
    - expand → four parts and three buttons, plus "View trace" on the agent card (AC-32)
    - Learn disabled with the hint, no "Reply to author" (AC-33)
    - accept → `POST /findings/:id/accept`, the tag shown, and the reviews and multi-run keys invalidated (AC-34)
  - `FindingCard.test.tsx`: Learn absent by default.
- Skills: frontend-architecture, next-best-practices, react-best-practices, react-testing-library
- Depends on: S16
- Check: `scripts/check.sh client typecheck lint test -- TabsView FindingCard MultiRunResults`

### S17b. Client: "View trace" opens the shared RunTraceDrawer (columns and tabs)
- Package / layer: client / results page (phase a; wiring only)
- ACs: client AC-28; D-7
- Context:
  - client AC-28: when the user presses "View trace" in a column or tab, the page opens the existing run trace drawer for that run: the live log while running, the stored trace after.
  - D-7: it is the same `RunTraceDrawer` the PR page uses, whole and unchanged — the Agent Run header and everything in it (configuration, stats, prompt assembly, copy raw output, live log while running). No new trace UI.
  - The drawer is the default export of `@/components/run-trace-drawer` (moved in S11), with props `{ runId, agentName, prNumber, findings, running, onClose }`. Its data hooks (`useRunEvents`, `useRunTrace`) live inside it, so the results page adds no trace hook.
  - Accepted reading: `canViewTrace(column)` is false only for a `deleted` column whose run is gone. A D-2 column (run kept, review deleted) still opens the trace.
  - The page polls every 4 s while running. An open drawer must not close or remount when a poll changes the column. Keep the drawer state keyed by `run_id`, and pass `running` from the latest column status.
- Agent: implementer — Lane: client
- Files: changed `client/src/app/repos/[repoId]/multi-agent/[multiRunId]/_components/MultiRunResults/MultiRunResults.tsx`; new test `…/MultiRunResults/MultiRunResults.trace.test.tsx`. `client/src/components/run-trace-drawer/**` is **not** edited.
- Do:
  - In `MultiRunResults`, hold `traceRunId: string | null` in state.
  - `onViewTrace(column)` sets it from `column.run_id`. The same handler serves `ColumnsView` and `TabsView`.
  - When it is set, find the column by `run_id` in the current data and render `<RunTraceDrawer runId={col.run_id} agentName={col.agent_name} prNumber={data.pr_number} findings={col.findings} running={col.status === 'running'} onClose={() => setTraceRunId(null)} />`.
  - Nothing wraps or replaces any of its parts.
- Tests: with the step — `MultiRunResults.trace.test.tsx` (`renderWithProviders`, `mockApi`; mock `/runs/:id/events` and `/runs/:id/trace` as `src/components/run-trace-drawer/RunTraceDrawer.test.tsx` does):
  - **Finished run, from a column:** a 2-column multi-run (`done`, `running`). Press "View trace" in the done column's footer. The drawer opens with its own Agent Run header and agent name, and the app requests `GET /runs/<that column's run_id>/trace`. The stored trace view renders: assert a configuration/stats element and the copy-raw-output control the existing drawer test asserts.
  - **Running run, from a column:** the drawer opens on the live log, subscribes to `/runs/<that run_id>/events`, and does not request the trace while running.
  - **From a tab:** Tabs on agent 2, then "View trace" on its agent card → the drawer opens for agent 2's `run_id`.
  - **Close and poll:** `onClose` removes the drawer. A poll that updates the column while it is open keeps it open.
  - **Deleted column:** no "View trace" button.
- Skills: frontend-architecture, react-best-practices, react-testing-library
- Depends on: S17
- Check: `scripts/check.sh client typecheck lint test -- MultiRunResults.trace RunTraceDrawer`. Then, from `client/`, two greps:
  - `grep -rlE "useRunTrace|useRunEvents|LiveLogStream|TraceBody" "src/app/repos/[repoId]/multi-agent"` prints only test files.
  - `grep -rn "run-trace-drawer" "src/app/repos/[repoId]/multi-agent" | grep -v test` prints exactly the one import in `MultiRunResults.tsx`.

### S21. Client: "Where agents disagree" block (phase b)
- Package / layer: client / results page
- ACs: client AC-37, AC-38, AC-39, AC-40, AC-41, AC-42, AC-43, AC-44, AC-45
- Context:
  - AC-37: under both modes, one card per group in the server's order with "file:line", the title, and one cell per agent with its name and take (the severity label in its colour, "did not flag", "failed", "cancelled", "running", "run deleted"; a review deleted under a `done` run is "run deleted").
  - AC-38: only the run's agents.
  - AC-39: "did not flag" has no reason; a flagged cell shows the finding title and a "dismissed" mark.
  - AC-40: a click on a flagged cell → `?view=tabs&agent=<id>&finding=<id>` with that card expanded.
  - AC-41: the "Show only conflicts" toggle, off by default, filters on `group.conflict`.
  - AC-42: no groups → "No findings to compare"; toggle on and no conflict → "Agents agree on every location".
  - AC-43: any running column → "Comparison updates as agents finish".
  - AC-44: a one-column run → no block.
  - AC-45: the toggle is `role="switch"` named "Show only conflicts"; the severity text is shown beside the dot.
  - It types against the S1 contracts (`Conflict`, `ConflictTake`) and mocks the API, so it does not wait for the server lane's S19/S20.
- Agent: implementer — Lane: client
- Files: new `…/[multiRunId]/_components/WhereAgentsDisagree/{WhereAgentsDisagree.tsx, helpers.ts, helpers.test.ts, constants.ts, styles.ts, index.ts, WhereAgentsDisagree.test.tsx}`; changed `…/MultiRunResults/MultiRunResults.tsx`, `client/messages/en/runs.json`.
- Do:
  - `helpers.ts`: `visibleGroups(groups, onlyConflicts)`, `emptyStateKey(groups, onlyConflicts): 'noGroups'|'allAgree'|null`, `takeLabelKey(take)`. Severity colours come from the existing severity map.
  - `MultiRunResults` renders the block when `columns.length > 1` and passes `onOpenFinding(agentId, findingId)`, which updates the URL.
  - New keys go under `runs.page.disagree.*`.
- Tests: with the step:
  - `WhereAgentsDisagree.test.tsx`:
    - three takes in order (AC-37)
    - 2 cells per card in a 2-agent run (AC-38)
    - not_flagged label only, the dismissed mark (AC-39)
    - click → URL and expanded card, rendered inside `MultiRunResults` (AC-40)
    - toggle 3 → 1 (AC-41)
    - both empty texts (AC-42)
    - the running note (AC-43)
    - one column → no heading (AC-44)
    - `getByRole('switch', { name: 'Show only conflicts' })` and the severity text (AC-45)
  - `helpers.test.ts`: cases for each helper.
- Skills: frontend-architecture, next-best-practices, react-best-practices, react-testing-library
- Depends on: S17b (end of phase a in this lane); contracts from S1
- Check: `scripts/check.sh client typecheck lint test -- WhereAgentsDisagree MultiRunResults`

## Traceability

Rows start from each spec's Traceability table; the plan adds steps and tests. "it" files need Docker.

| AC | Source (from spec) | Step(s) | Test (file › name) | Verify (from spec) |
|---|---|---|---|---|
| server AC-1 | request item 3; Q3 | S1, S8, S9, S10 | `server/test/multi-agent.it.test.ts › launch answers with ids while runs are running` | it |
| server AC-2 | request item 2 | S8, S10 | `multi-agent.it.test.ts › each run ends done with a trace` | it |
| server AC-3 | design fan-out; `run-executor.ts:192` | S5 | `server/test/reviews-concurrency.test.ts › keeps 4 in flight and starts the 5th after one release` | unit |
| server AC-4 | failure isolation | S5, S8 | `reviews-concurrency.test.ts › a failing agent does not stop the others` | unit |
| server AC-5 | unknown agent | S8, S10 | `multi-agent-service.test.ts › unknown agent → NotFound, nothing started`; `multi-agent.it.test.ts › 404 creates no rows` | it |
| server AC-6 | empty list; Q7; amendment | S1, S9, S10 | `multi-agent-routes.test.ts › 422 on [] / 9 distinct / 33 entries / "abc" / no body`; `multi-agent.it.test.ts › 422 creates no rows` | it |
| server AC-7 | duplicates | S7, S8 | `multi-agent-domain.test.ts › distinctIds`; `multi-agent-service.test.ts › duplicate ids start one run` | unit |
| server AC-8 | `service.ts:139` | S6, S8, S10 | `multi-agent.it.test.ts › reuses the running run of agent A` | it |
| server AC-9 | `RunReviewDropdown` behaviour | S8 | `multi-agent-service.test.ts › a disabled agent gets a run` | unit |
| server AC-10 | design header; D4 | S1, S8, S10 | `multi-agent.it.test.ts › columns in request order with fields` | it |
| server AC-11 | meta row; INSIGHTS cost | S7 | `multi-agent-domain.test.ts › totalCost` | unit |
| server AC-12 | `MetaRow` | S7 | `multi-agent-domain.test.ts › totalDuration` | unit |
| server AC-13 | workspace | S8, S10 | `multi-agent.it.test.ts › other workspace → 404` | it |
| server AC-14 | Q8 | S4, S8, S10 | `multi-agent.it.test.ts › latest returns the newer; none → 404` | it |
| server AC-15 | Q9 | S4, S8, S10 | `multi-agent.it.test.ts › deleted agent keeps its column name` | it |
| server AC-16 (incl. D-2) | Q9; amendment | S4, S7, S8, S10, S19, S20 | `multi-agent-domain.test.ts › columnStatus`; `multi-agent.it.test.ts › deleted run and deleted review → deleted columns`; `› both agents' takes are deleted in every group`; `multi-agent-grouping.test.ts › deleted column take is deleted` | it |
| server AC-17 | attribution | S8, S10 | `multi-agent.it.test.ts › each finding links to its column's run and agent` | it |
| server AC-18 | `eval/domain.ts:40`; Q4 | S19, S20 | `multi-agent-grouping.test.ts › overlap groups are transitive and per file`; `› overlaps copy equals eval overlaps` | unit |
| server AC-19 | design takes; D2, D4 | S1, S19 | `multi-agent-grouping.test.ts › one take per column in order` | unit |
| server AC-20 | D3; Q5 | S1, S19 | `multi-agent-grouping.test.ts › not_flagged take has no note` | unit |
| server AC-21 | Q11 | S1, S19 | `multi-agent-grouping.test.ts › dismissed finding is flagged and marked` | unit |
| server AC-22 | `observability.ts:61` | S1, S19 | `multi-agent-grouping.test.ts › conflict rule` | unit |
| server AC-23 | design title | S19 | `multi-agent-grouping.test.ts › title by severity then confidence` | unit |
| server AC-24 | Q10 | S19 | `multi-agent-grouping.test.ts › conflicts first ordering` | unit |
| server AC-25 | code, no model | S19, S20 | `multi-agent-grouping.test.ts › pure input`; `multi-agent.it.test.ts › two reads give equal groups` | unit, it |
| server AC-26 | estimate from past runs; amendment | S1, S8, S9, S10 | `multi-agent-estimates.it.test.ts › three bases`; `› 51 ids → 422` | it |
| server AC-27 | Q6; D6 | S6, S7, S10 | `multi-agent-estimate.test.ts › this_pr uses the latest`; `multi-agent-estimates.it.test.ts › 8200 ms $0.06` | it |
| server AC-28 | Q6; amendment | S6, S7, S10 | `multi-agent-estimate.test.ts › median odd, even, 7001+8000 → 7501`; `multi-agent-estimates.it.test.ts › 8000 ms $0.05 sample 3` | it, unit |
| server AC-29 | no history | S7, S10 | `multi-agent-estimates.it.test.ts › new agent and older-model agent → none` | it |
| server AC-30 | INSIGHTS cost on done | S6, S7 | `multi-agent-estimate.test.ts › ignores failed and ci runs` | unit |
| server AC-31 | D5; Q15; amendment | S6, S8, S10 | `multi-agent-estimates.it.test.ts › last_summary from a done run on this PR; newer summary-kind ignored; other PR null` | it |
| client AC-1 | request item 1 | S12, S13 | `AgentPicker.test.tsx › lists agents with model, disabled hint, estimate` | component |
| client AC-2 | Q13 | S13 | `AgentPicker/helpers.test.ts › initialChecked`; `AgentPicker.test.tsx › enabled checked` | component |
| client AC-3 | Q7 | S12, S13 | `AgentPicker/helpers.test.ts › pickerRunState 0/2/9`; `AgentPicker.test.tsx › hint at 9` | unit, component |
| client AC-4 (+ D-5) | item 2; Q3, Q14; amendment | S12, S13 | `AgentPicker.test.tsx › one POST; latest refetched; link href`; `› fresh render shows link`; `› latest 404 → no link` | component |
| client AC-5 | `RunReviewDropdown` states | S13 | `AgentPicker.test.tsx › loading / error / no agents` | component |
| client AC-6 | merged warning | S13 | `AgentPicker.test.tsx › merged warning, run enabled` | component |
| client AC-7 | NF a11y | S13 | `AgentPicker.test.tsx › keyboard: Tab, Space, Escape returns focus` | component |
| client AC-8 | design step 1; Q16 | S15 | `ConfigureRun.test.tsx › only open PRs` | component |
| client AC-9 | Q16; INSIGHTS | S14 | `Sidebar.test.tsx › multi-agent item href and aria-current` | component |
| client AC-10 | `ma-config-empty` | S15 | `ConfigureRun.test.tsx › pick a PR first, button disabled` | component |
| client AC-11 | `PersonaPickCard`; Q13, Q15 | S12, S15 | `multi-agent-run.test.ts › estimateParts`; `ConfigureRun.test.tsx › card summary, estimate, checked` | component |
| client AC-12 | Select all | S15 | `ConfigureRun.test.tsx › select all / clear all` | component |
| client AC-13 | `RunConfig` labels; Q7 | S15 | `ConfigureRun/helpers.test.ts › runButtonState 0/1/4/9` | unit |
| client AC-14 | design estimate | S12, S15 | `multi-agent-run.test.ts › totalEstimate 8.2 / 0.20` | unit |
| client AC-15 | Q17 | S12, S15 | `multi-agent-run.test.ts › totalEstimate with one missing` | unit |
| client AC-16 | double click | S15 | `ConfigureRun.test.tsx › two clicks while pending → one POST` | component |
| client AC-17 | `onRun`; Q16 | S15 | `ConfigureRun.test.tsx › pushes the results URL` | component |
| client AC-18 | launch error | S15 | `ConfigureRun.test.tsx › 429 inline, selection kept` | component |
| client AC-19 | `e-ma` | S15 | `ConfigureRun.test.tsx › no agents empty state` | component |
| client AC-20 | "Configure run" button | S15, S16 | `ConfigureRun.test.tsx › preselects from ?pr&agents`; `MultiRunResults.test.tsx › Configure run link` | component |
| client AC-21 | header + `MetaRow`; D1, D10; Q12 | S16 | `MultiRunResults.test.tsx › header and meta texts` | component |
| client AC-22 | D8; Q18 | S16 | `[multiRunId]/helpers.test.ts › parseView`; `MultiRunResults.test.tsx › view and agent in URL` | component |
| client AC-23 | `ColumnsView` | S16 | `MultiRunResults.test.tsx › column order and headers` | component |
| client AC-24 | D6; Q22 | S15, S16 | `multi-agent/helpers.test.ts › agentPalette 0–8 wraps` | unit |
| client AC-25 | live statuses; D4 | S12, S16 | `MultiRunResults.test.tsx › running then done (fake timers)` | component |
| client AC-26 | D4; server AC-16 | S16 | `AgentColumnCard.test.tsx › failed with error; run deleted` | component |
| client AC-27 | D12; Q21 | S16 | `[multiRunId]/helpers.test.ts › columnFindings`; `MultiRunResults.test.tsx › 5 cards and +2 more` | unit, component |
| client AC-28 (+ D-7) | request item 6; user emphasis | S11, S16, S17, **S17b** | `MultiRunResults.trace.test.tsx › finished column opens the shared drawer on its run_id trace`; `› running column opens the live log for its run_id`; `› tab View trace opens agent 2's run`; `› no button on a deleted column` | component |
| client AC-29 | empty column | S16 | `AgentColumnCard.test.tsx › No findings` | component |
| client AC-30 | `ColumnsView` overflow | S16 | manual — 6 agents in the browser (jsdom has no layout) | manual |
| client AC-31 | `TabsView` | S16, S17 | `[multiRunId]/helpers.test.ts › scoreTone 70/69/50/49`; `TabsView.test.tsx › running tab text` | unit, component |
| client AC-32 | `FindingCard` | S11, S17 | `TabsView.test.tsx › expanded card parts and buttons` | component |
| client AC-33 | D7; Q19 | S17 | `TabsView.test.tsx › Learn disabled, no Reply` | component |
| client AC-34 | finding actions | S12, S17 | `TabsView.test.tsx › accept posts and invalidates`; `multi-agent.test.tsx › finding action invalidates multi-run` | component |
| client AC-35 | unknown id | S16 | `MultiRunResults.test.tsx › 404 not-found with link` | component |
| client AC-36 | D4 | S16 | `MultiRunResults.test.tsx › loading; 500 with retry` | component |
| client AC-37 | `ConflictsSection` | S21 | `WhereAgentsDisagree.test.tsx › takes in order` | component |
| client AC-38 | D2 | S21 | `WhereAgentsDisagree.test.tsx › only the run's agents` | component |
| client AC-39 | D3; Q5, Q11 | S21 | `WhereAgentsDisagree.test.tsx › no reason; dismissed mark` | component |
| client AC-40 | D9; Q23 | S17, S21 | `WhereAgentsDisagree.test.tsx › click opens tab with finding expanded` | component |
| client AC-41 | toggle | S21 | `WhereAgentsDisagree.test.tsx › only conflicts` | component |
| client AC-42 | D13 | S21 | `WhereAgentsDisagree.test.tsx › two empty texts` | component |
| client AC-43 | D13 | S21 | `WhereAgentsDisagree.test.tsx › running note` | component |
| client AC-44 | D14; Q20 | S21 | `WhereAgentsDisagree.test.tsx › hidden for one agent` | component |
| client AC-45 | NF a11y | S21 | `WhereAgentsDisagree.test.tsx › named switch; text beside dot` | component |
| NF 300 ms (D-1) | server Non-functional | S8 | manual — plan-verifier times `GET /multi-agent-runs/:id` once on the dev DB, 8 × 50 | manual |
| D-4c | amendment (reviews-module changes) | S5 | `reviews-concurrency.test.ts › cancelled queued run is skipped and flag cleared` | unit |

## Contracts and data

- Zod contracts (both copies, `contracts/observability.ts`, identical bytes):
  - changed `AgentColumn`, `ConflictTake`, `Conflict`, `MultiAgentRun`; removed `AgentColumnFinding`
  - new `AgentColumnStatus`, `TakeFinding`, `MultiAgentRunRequest`, `MultiAgentRunStarted`, `EstimateBasis`, `AgentEstimate`, `AgentEstimatesQuery`
  - fields as in S1; reused `FindingRecord`, `Verdict`, `Severity`, `ReviewRunTarget`
  - `MultiAgentRun.conflicts` is renamed to `groups`: it holds every location group, and `conflict` is a flag on each
- Migration: yes, one, generated by `pnpm db:generate` from `server/`. It creates `multi_agent_run_agents` (the PK `(multi_agent_run_id, position)`, an FK cascade to `multi_agent_runs`, an index on `run_id`, `run_id`/`agent_id` without FK by decision) and the index `multi_agent_runs_pr_ran_idx`. Nothing is dropped or renamed. The table is registered in `src/db/schema.ts`.
- No new LLM call, no new env var, no new dependency. The trace drawer reuses the existing `/runs/:id/trace` and `/runs/:id/events`.

## Tests

Every test is written by the implementer of its step, together with the code.

- `server/test/multi-agent-contracts.test.ts` (S1). Happy path: a valid request and query parse. Edge: [], 9 distinct, 33 raw, `"abc"`, 51 estimate ids. No mocks. Covers AC-6, AC-26, D-6.
- `server/test/reviews-concurrency.test.ts` (S5). Happy path: 6 agents, 4 in flight. Edge: one throws; a queued run is cancelled. Mocks: fake store, run bus and blocking LLM. Covers AC-3, AC-4, D-4c.
- `server/test/multi-agent-domain.test.ts`, `multi-agent-estimate.test.ts` (S7). Plain cases. Covers AC-7, 11, 12, 16, 27–30.
- `server/test/multi-agent-service.test.ts` (S8, S20). In-memory ports. Covers AC-5, 7, 9, 10, 15, 16, groups.
- `server/test/multi-agent-routes.test.ts` (S9). `buildApp` with overrides and a stub DB. Covers AC-6, AC-26 422s and the estimates route match.
- `server/test/multi-agent.it.test.ts`, `multi-agent-estimates.it.test.ts` (S10, S20). Postgres testcontainer, mocks for LLM, GitHub and git. Covers AC-1, 2, 5, 6, 8, 10, 13–17, 25, 26–29, 31.
- `server/test/multi-agent-grouping.test.ts` (S19). Plain cases and the overlap guard. Covers AC-16 takes, AC-18–AC-25.
- Client helpers:
  - S12: `src/lib/multi-agent-run.test.ts`, `format-cost.test.ts`.
  - S13: `AgentPicker/helpers.test.ts`.
  - S15: `multi-agent/helpers.test.ts`, `ConfigureRun/helpers.test.ts`.
  - S16: `[multiRunId]/helpers.test.ts`.
  - S21: `WhereAgentsDisagree/helpers.test.ts`.
- Client components:
  - `src/lib/hooks/multi-agent.test.tsx` (S12)
  - `AgentPicker.test.tsx` (S13)
  - `Sidebar.test.tsx` (S14)
  - `ConfigureRun.test.tsx` (S15)
  - `MultiRunResults.test.tsx`, `AgentColumnCard.test.tsx` (S16)
  - `TabsView.test.tsx`, `FindingCard.test.tsx` (S17)
  - `WhereAgentsDisagree.test.tsx` (S21)

  They use `renderWithProviders`/`mockApi`; `fetch` and `next/navigation` are mocked.
- `MultiRunResults.trace.test.tsx` (S17b). Happy path: a finished column → the shared drawer on its `run_id` trace. Edge: a running column → the live log on its `run_id`; a tab entry; a deleted column has no button; a poll keeps the drawer open. Mocks: the `/runs/:id/trace` and `/runs/:id/events` stubs from `RunTraceDrawer.test.tsx`. Covers client AC-28, D-7.

## Execution

Run with `/run-plan docs/plans/m7-multi-agent-review.md`. Mode is multi-agent, with **exactly three implementer calls**
(user limits, 2026-12-20).

1. **Lane `contracts`** (one implementer, alone, first): S1.
2. **Lanes `server` and `client` in parallel**, concurrency 2, one implementer each. They start after S1 is green, and each runs its steps in order with phase (a) before phase (b). Neither lane waits for the other.
   - `server`: S4 → S5 → S6 → S7 → S8 → S9 → S10 → S19 → S20.
   - `client`: S11 → S12 → S13 → S14 → S15 → S16 → S17 → S17b → S21.
   - The lanes share no file.
3. **Post-implementation pipeline** (as chosen by the user):
   1. **plan-verifier, once:** the whole-change verification below and every Traceability row.
   2. **At most one fix round:** one implementer call for all reported gaps, then a plan-verifier re-check of only the row numbers it reported. Gaps still open after that round are reported to the user, not fixed again.
   3. **architecture-reviewer, once.**
   - Not run in this pass: security-reviewer, doc-writer, the final plan-verifier AC → step → test → commit matrix, the deep retro.

## Verification (whole change)

Run once by the plan-verifier, not by the implementer.

- contracts: `scripts/check.sh contracts`
- server: `scripts/check.sh server` · `scripts/check.sh server it` (Postgres tests; needs Docker — main session). The onion-architecture hand greps run from `server/` and print nothing new.
- client: `scripts/check.sh client` · `cd client && pnpm build` (main session; not while `pnpm dev` is up — `client/INSIGHTS.md` 2026-11-21). The frontend-architecture greps 1–6 add no line. The S17b greps hold: no trace hook or trace component under `multi-agent/`, and `src/components/run-trace-drawer/**` differs from the old route copy only in import paths (`git diff -M main -- client/src`).
- reviewer-core: `scripts/check.sh reviewer-core` (the contract change reaches its typecheck)
- mcp-server: not changed, not run.
- Manual:
  - D-1: time `GET /multi-agent-runs/:id` on the dev database for an 8-agent × 50-finding multi-run; target < 300 ms.
  - client AC-30: horizontal scroll with 6 agents in the browser.
  - client AC-28 / D-7 in the browser: "View trace" on a running column shows the live log; on a finished column it shows the same Agent Run drawer as the PR page.
- e2e flows that may break: `01-app-boot` (new sidebar item), `02-repo-pulls-detail`, `04-pr-findings`, `05-pr-diff`, `09-pr-brief` (the PR header changes from "Run Review" to the picker; the `FindingCard` and `RunTraceDrawer` imports move). No flow asserts the old button text today. Run `./scripts/e2e.sh` (main session).
- `git status` shows no change under `ci/` or `agent-runner/` beyond what was staged before the run.

## Risks and open questions

- **Two launches at once can put 8 calls in flight.** The limit of 4 is per launch (accepted by the user).
- **A queued run counts its duration from its own start**, not from the launch: `runOneAgent` takes `start` itself. Estimates and totals therefore stay comparable with single runs.
- **The launch writes after the runs start.** `startRuns` creates the `agent_runs` rows and starts the background work before `store.create` writes the multi-run. If that insert fails, the runs still finish as ordinary runs, and the client gets a 500 with no multi-run id. This is rare, and it is not worth a cross-module transaction.
- **The read loads every review of the PR.** The read uses `reviewsForPull(prId)`, which loads all of the PR's reviews and findings. On a PR with a long history it may miss the 300 ms target (D-1). Fallback, if the manual check fails: a `reviewsForRuns(runIds)` read on `ReviewRepository`, as a plan revision.
- **AC-31 ignores seeded reviews with no `run_id`.** It joins on a `done` run, so a seeded review without a `run_id` is not counted. The S10 test seeds its review together with a done run.
- **A queued run's drawer shows only the shared pre-work log** until the agent starts. That is the existing drawer's behaviour, unchanged (D-7).
- **The server lane is long.** Nine steps run in one implementer call. If it runs out of context, `/run-plan` resumes the lane at the first step whose Check is not green. No step depends on the client lane.

## Out of scope

- Any change in `ci/` or `agent-runner/` (worktree A boundary). The staged `agent-runner/` files are not touched.
- Any new or changed trace UI. `RunTraceDrawer` is reused as it is.
- The Compose Review drawer, Per-Agent Stats, Memory/"Learn" behaviour, "Reply to author", a multi-run history list, worktree fan-out, and grouping by anything but location.
- Changes to `POST /pulls/:id/review`'s request, prompt assembly, the grounding gate or the score rule.
- Spec changes (spec-creator). Security review, docs and the final matrix are not run in this pass (see Execution).
