# Development Plan: Eval Pipeline — regression set for a reviewer agent (M6, L06)

- Specs: SPEC-04 — [server](../../server/specs/M6-eval-pipeline.md) (AC-1…AC-57), [client](../../client/specs/M6-eval-pipeline.md) (AC-1…AC-56)
- Packages: server, client (contracts in both `@devdigest/shared` copies; `reviewer-core` typechecks against the server copy)
- Execution mode: multi-agent via `/run-plan` — chosen by the user on 2026-12-13 (in the delegation; not asked again)
- Status: implemented — 2026-12-13        <!-- the user approves the plan; then `approved — <date>`; `/run-plan` runs only an approved plan -->
- Branch: `feat/l06-eval-pipeline` (spec commit 65703fa). Deadline 2026-12-13 23:45 EET.

AC IDs always carry their package: `server AC-n` / `client AC-n` (both specs start at AC-1).

## Open questions (each has a default; the plan is written assuming the default)

None of these blocks the plan. Say "defaults OK" or override one; Q2, Q3 and Q5 touch behaviour and would go back
to the `spec-creator` if overridden.

1. **server AC-28 says "build the app" but the reaper lives in `server.ts`.** `server/src/server.ts:39-46` runs
   `reviewRepo.reapStaleRunningRuns()` after `buildApp` on purpose ("so tests that build the app never query the
   database"; `server/INSIGHTS.md` 2026-11-27). **Default:** add the eval reaper next to it in `server.ts`
   (`container.evalService.reapInterrupted()`); the `it` test inserts a `running` run, calls
   `app.container.evalService.reapInterrupted()` on a built app, and asserts `failed` / `interrupted`. Test shape
   only; the behaviour on boot is the spec's.
2. **client AC-4 needs the agent id for the "Already an eval case" link, but server AC-6 puts only the case id in
   `error.details`.** `FindingRecord` carries no agent id (`server/src/vendor/shared/contracts/review-api.ts:15`).
   **Default:** `details = { case_id, owner_id }` (additive; AC-6 still holds).
3. **server AC-36 when two or three metrics drop by ≥ 1 point.** **Default:** the alert names the metric with the
   largest drop; ties go recall > precision > grounding. Drop is `round((previous − latest) × 100, 1)` points and
   alerts at `≥ 1`.
4. **server AC-49 "real OpenRouter calls" if the Security Reviewer is not on OpenRouter.** It is seeded as
   `openrouter` / `deepseek/deepseek-v4-flash` (`server/src/db/seed.ts:16-17`). **Default:** the script always uses
   provider `openrouter`; model = the agent's model when its provider is `openrouter`, else
   `SENSITIVITY_FALLBACK_MODEL = 'deepseek/deepseek-v4-flash'`; it prints the model it used.
5. **server AC-39 Promote when a skill or repo of version v no longer exists.** `agent_skills.skill_id` and
   `agent_context_docs.repo_id` have FKs (`server/src/db/schema/agents.ts:60,84`); restoring a deleted one would
   500. **Default:** Promote drops links to skills that are no longer in the workspace and context documents of
   repos no longer in the workspace, and keeps everything else of version v.

## Goal and definition of done

An agent author turns accepted / dismissed findings (or a pasted diff) into eval cases, runs the agent on a
frozen snapshot of its active cases (suite, one case, or every agent), and reads recall, precision, grounding pass
rate and invalid citations computed in code with no model call. History, trend, regression alert, a compare of two
runs with a prompt diff, and Promote of a compared version are in the studio. The seed brings ≥ 8 curated cases,
`pnpm verify:l06` is green with no network and no key, and `pnpm eval:sensitivity` shows the metrics move on a real
model.

- [ ] Every AC of both specs (57 server + 56 client = 113) has a step, a test or a named manual check, and passes (see Traceability)
- [ ] `cd server && pnpm verify:l06` exits 0 with no API key and no network (server AC-56); the it files in it skip cleanly without Docker
- [ ] An eval run writes no `agent_runs`, `reviews` or `findings` rows (spec non-goal; asserted in `test/eval-runs.it.test.ts`)
- [ ] `pnpm db:generate` produced two migrations (0021 additive, 0022 drops only) with no interactive prompt; no applied migration edited
- [ ] `scripts/check.sh contracts` prints `ok` (the two copies are byte-identical)

## Requirements review

- Resolved (defaults, see Open questions): Q1 reaper location; Q2 `owner_id` in `eval_case_exists` details;
  Q3 alert tie rule; Q4 sensitivity model; Q5 Promote with missing skills / repos.
- Execution mode: multi-agent via `/run-plan` (given by the user).
- Recommendations applied in the plan (how to build, no behaviour change):
  - Reuse `reviewPullRequest` + the grounding gate as-is; the eval prompt gets no repo map / callers / specs /
    intent / memory simply by not passing them (`reviewer-core/src/review/run.ts:45-105` omits empty sections). — S6
  - Reuse `agents` version snapshots (`AgentVersionConfig`, `server/src/vendor/shared/contracts/knowledge.ts:334`) for
    Promote instead of a new store. — S8
  - Reuse the M2 line diff (`lineDiffToPatch`) by moving it to `client/src/lib/line-diff.ts` for its second
    consumer, rendered with the shared `DiffViewer`. — S12
  - A partial unique index `eval_runs (agent_id) WHERE status = 'running'` backs server AC-24 against a race between
    two quick POSTs (the service check alone is check-then-insert). — S2, S4
  - Two migrations, additive then drops, to avoid the drizzle-kit rename prompt (`server/INSIGHTS.md` 2026-11-28). — S2
  - Dataset version = FNV-1a 32-bit (pure TS, no `node:crypto`, so it stays in `domain.ts`). — S3
  - Keep the old `EvalRun` / `EvalPerTrace` contracts (used by `server/test/contracts.test.ts:141`); new shapes get
    new names (`EvalRunSummary`, `EvalRunDetail`); the unused `EvalCase`, `EvalCaseInput`, `EvalRunRecord`,
    `EvalRunResult`, `EvalTrendPoint`, `EvalDashboard` are reshaped (spec Module interactions allows it). — S1
- Recommendations rejected or deferred: none.

## Context found

- Tables exist and are empty of code: `eval_cases`, `eval_runs` — `server/src/db/schema/eval.ts:7-35`.
  `eval_runs.case_id` is `NOT NULL` with `ON DELETE CASCADE` (would delete history with the case → must go, AC-15).
- Contracts to reshape: `EvalCase` (`contracts/knowledge.ts:73`), `EvalCaseInput`, `EvalRunRecord`, `EvalRunResult`,
  `EvalTrendPoint`, `EvalDashboard` (`contracts/eval-ci.ts:20-90`). No consumer outside `vendor/shared` except
  `EvalRun` in `server/test/contracts.test.ts:14,141`.
- Engine: `reviewPullRequest(input): ReviewOutcome` with `review.findings` (kept), `dropped`, `costUsd` —
  `reviewer-core/src/review/run.ts:45-135`; `formatSkills` — `reviewer-core/src/index.ts:15`.
- How the review run calls it (pattern to copy, minus repo-intel / context / intent) —
  `server/src/modules/reviews/run-executor.ts:255-340`; `REVIEW_MAX_OUTPUT_TOKENS = 16_384`, `REVIEW_STRATEGY =
  'single-pass'` — `server/src/modules/reviews/constants.ts:12,24`.
- Background launch pattern: `void this.executor.executeRuns(...).catch(...)` — `server/src/modules/reviews/service.ts:156`.
- LLM resolver throws `NotConfiguredError` (409 `not_configured`) — `server/src/platform/container.ts:361`, `platform/errors.ts:58`.
- No 409 error class with a custom code exists — `server/src/platform/errors.ts` (add `ConflictError`).
- Diff parser `parseUnifiedDiff` (needs `diff --git` / `+++ b/` headers; hunks carry `newLineNumbers`) —
  `server/src/adapters/git/diff-parser.ts:14`; exposed as `container.parseDiff` (`container.ts:137`).
- PR files with GitHub `patch` (hunk text, no file headers) — `PrFile` `contracts/platform.ts:212`,
  `PullsRepository.filesAndCommits` `server/src/modules/pulls/repository.ts:162`, `getById` `:81`.
- Findings / reviews: `findings.file/start_line/accepted_at/dismissed_at`, `reviews.agent_id` (nullable, `set null`)
  — `server/src/db/schema/reviews.ts:16-61`; review repo methods — `server/src/modules/reviews/repository.ts:109-117`
  (no "finding with its review" read yet → add one).
- Effective skills `{ id, version, name, body, … }` — `server/src/modules/skills/service.ts:91`, `skills/domain.ts:35`.
- Agents: `AgentStore` (`getVersion`, `listVersions`, `update`, `setSkills`) — `server/src/modules/agents/ports.ts:55-80`;
  snapshot writer `snapshotVersion` — `server/src/modules/agents/repository.ts:166`; service built at the top of
  `agents/routes.ts:84-92`; `AgentsService` constructed in `test/agents-links.test.ts`, `test/agents-versions.it.test.ts`.
- Container overrides for a fake LLM: `ContainerOverrides.llm` — `container.ts:77`; `MockLLMProvider` — `adapters/mocks.ts:60`.
- Boot reaper — `server/src/server.ts:39-46`. Integration harness `startPg`, `dockerAvailable` — `server/test/helpers/pg.ts`,
  pattern `server/test/integration.it.test.ts:11-12`.
- `server/package.json` scripts: no `verify:*` yet; `tsx`, `drizzle-kit 0.31`, `testcontainers` present.
- Client: agent tabs `client/src/app/agents/[id]/constants.ts` (`TABS`), `helpers.ts` (`parseAgentTab`);
  `FindingCard` `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingCard/` (rendered by `FindingsPanel`
  and `DiffFindingCard`); `lineDiffToPatch` in `src/app/skills/_components/SkillDetail/_components/VersionDiffModal/helpers.ts`;
  `@devdigest/ui` has `Sparkline`, `LineChart`, `MetricCard` (`src/vendor/ui/charts/index.ts`), `Modal`, `Checkbox`,
  `Drawer`; `ConfirmDialog` in `src/components/confirm-dialog`; nav `src/vendor/ui/nav.ts:30-35`; test providers
  `src/test/render.tsx:21` (no `eval` namespace yet); `messages/en/eval.json` exists with older keys.
- INSIGHTS that shape this plan:
  - `server/INSIGHTS.md` 2026-11-28 — drop + add in one `db:generate` triggers the interactive rename prompt → two migrations.
  - `server/INSIGHTS.md` 2026-11-21 / Key Facts — the two shared copies drift; diff them (`scripts/check.sh contracts`).
  - `server/INSIGHTS.md` 2026-11-28 — `.default()` fields become required in `z.infer`; avoid `.default()` on response contracts.
  - `server/INSIGHTS.md` 2026-11-26 — absent POST body: no body schema (brief pattern), or `z.preprocess((b) => b ?? {}, S)`.
  - `server/INSIGHTS.md` 2026-11-26 — adapters built from secrets are injected as resolvers (`llm: (p) => container.llm(p)`).
  - `server/INSIGHTS.md` 2026-11-22 — run cost = sum of known costs, `null` when none known; round to 10 decimals.
  - `server/INSIGHTS.md` 2026-11-29 — cap author text before any regex; check the 100,000-char limit before parsing.
  - `server/INSIGHTS.md` 2026-12-06 — a new required dep on `AgentsServiceDeps` breaks every test that constructs it; fix fakes in the same step.
  - `server/INSIGHTS.md` 2026-12-06 — a module's `constants.ts` cannot import another module's `index.ts`; mirror values.
  - `server/INSIGHTS.md` 2026-11-28 — request validation failures answer 422 `validation_error`.
  - `client/INSIGHTS.md` 2026-11-28 — query keys only in `query-keys.ts`; inline-error mutations set `meta: { errorUi: "inline" }`.
  - `client/INSIGHTS.md` 2026-11-29 — add new namespaces to `MESSAGES` in `src/test/render.tsx`.
  - `client/INSIGHTS.md` 2026-11-28 — no `<…>` in ICU messages.
  - `client/INSIGHTS.md` 2026-11-28 — component tests use `renderWithProviders` + `mockApi`, never `vi.mock` of hooks.
  - `client/INSIGHTS.md` 2026-12-06 — `mockApi` records pathname only; read query strings from `vi.mocked(fetch).mock.calls`.
  - `client/INSIGHTS.md` 2026-12-06 — `noUncheckedIndexedAccess`: write `arr[0]?.` in tests; run typecheck after tests.
  - `client/INSIGHTS.md` 2026-12-06 — `Icon.X` components, not `<Icon name>`; `Button` does not forward refs (focus return, AC-50).
  - `client/INSIGHTS.md` 2026-11-29 — `fireEvent`, not `user-event`; `ToastProvider` adds its own `role="status"`.
  - `client/INSIGHTS.md` 2026-11-22 — vitest filters with `[repoId]` match nothing; filter by name fragment.
  - `client/INSIGHTS.md` 2026-12-06 — a `_components` child may not import its parent's `constants.ts` / `helpers.ts` (client depcruise).
- Docs vs code: server AC-28 "build the app" vs the reaper in `server.ts` (Open question 1). `server/INSIGHTS.md`
  2026-11-27 still says `buildApp` runs the reaper; the code (`server.ts:39`) says otherwise — code wins.

## Affected packages and modules

| Package | Module / route / page | New or changed | Spec ACs |
|---|---|---|---|
| server + client | `vendor/shared/contracts/eval.ts`, `eval-ci.ts`, `knowledge.ts`, `index.ts` (both copies) | new / changed | all |
| server | `db/schema/eval.ts`, migrations 0021 + 0022 | changed / new | AC-7, 15, 17, 24 |
| server | `modules/eval/` (domain, constants, ports, service, repository, routes, index) | new | AC-1–38, 42–47 |
| server | `modules/reviews/repository.ts` (+ `repository/review.repo.ts`) — `findingForEvalDraft` | changed (read only) | AC-1–4 |
| server | `modules/agents/` (domain, ports, service, repository, routes) — Promote | changed | AC-39–41 |
| server | `platform/errors.ts` (`ConflictError`), `platform/container.ts` (`evalService`), `modules/index.ts`, `server.ts` | changed | AC-6, 22–25, 28 |
| server | `db/seed-evals.ts`, `db/seed.ts` | new / changed | AC-48 |
| server | `src/eval-sensitivity.ts`, `package.json` scripts | new / changed | AC-49–56 |
| client | `src/lib/api.ts`, `src/lib/hooks/evals.ts`, `hooks/agents.ts`, `hooks/query-keys.ts`, `messages/en/eval.json`, `src/test/render.tsx` | new / changed | all client |
| client | `src/lib/line-diff.ts`, `src/lib/eval-metrics.ts` | new (moved / new) | AC-22, 44, 45 |
| client | `src/components/eval-case-editor/` | new | AC-3, 6–19 |
| client | `FindingCard` (PR page) | changed | AC-1–5 |
| client | `src/components/eval-runs/` (RunsTable, CompareModal) | new | AC-41–50 |
| client | `src/app/agents/[id]` Evals tab | changed / new | AC-20–30 |
| client | `src/app/evals/[agentId]/page.tsx` + `_components/AgentEvalView` | new | AC-31–40 |
| client | `src/app/evals/page.tsx` + `_components/EvalDashboard`, `src/vendor/ui/nav.ts` | new / changed | AC-51–56 |

## Constraints applied

- One Zod schema per contract, both copies identical — root `AGENTS.md`, `zod` — S1 writes `contracts/eval.ts`
  once and copies it byte-for-byte; `scripts/check.sh contracts` and `test/eval-contract-copies.test.ts` prove it.
- Response contracts carry no `.default()` (INSIGHTS 2026-11-28); request contracts that need defaults use
  `.optional()` and the domain fills the value (`end_line` ← `start_line`).
- Migrations — root `AGENTS.md` — schema change + `pnpm db:generate --name …`; two generates (additive, then drops).
- Server layering — `onion-architecture` — new module `modules/eval/`; other modules are reached through ports wired
  in `platform/container.ts` (`reviewRepo`, `pullStore`, `agentsRepo`, `skillsService`, `llm`, `parseDiff`); eval
  writes only `eval_cases`, `eval_runs`, `eval_run_results`; Promote lives in `agents` (writes `agents` /
  `agent_versions`).
- `domain.ts` is pure: no clock, no `node:crypto`, no adapter; the diff parser is passed in as an argument
  (`DiffParser`), the clock through a `Clock` port in the service.
- Routes are thin: `getContext`, one service call, status code; params/body/querystring schemas in the route options;
  run-starting routes have no body schema (brief pattern, INSIGHTS 2026-11-26).
- Errors: `UnprocessableError('invalid_diff' | 'case_diff_too_large' | 'expectation_not_in_diff', …)` (422),
  new `ConflictError(code, message, details?)` (409) in `platform/errors.ts`, `NotFoundError` (404),
  `NotConfiguredError` (409) from the resolver. No numeric status outside `errors.ts`.
- No transaction across an LLM call — `drizzle-orm-patterns` — each case result is one short write after its review.
- Untrusted content — root `AGENTS.md`, `security` — case diff, PR title and body reach the model only through
  `reviewPullRequest` (fenced by `assemblePrompt` / `wrapUntrusted`); case name, notes and expectations never enter a
  prompt (the `task` line is a fixed constant); grounding gate unchanged.
- Secrets — the config snapshot holds no key; the sensitivity script resolves the key only via `container.llm`
  (secrets adapter) and never prints it; `process.env` is read only by `platform/config.ts`.
- Client data flow — `frontend-architecture` — `page → src/lib/hooks/evals.ts → src/lib/api.ts`; every string in
  `messages/en/eval.json`; UI from `@devdigest/ui`; rules in `helpers.ts`, values in `constants.ts`, styles in
  `styles.ts`. The case editor and the runs table / compare modal have consumers in unrelated routes → `src/components/`;
  `lineDiffToPatch` and the metric formatters have consumers in `src/components` and routes → `src/lib/`.
- PR content in the client (diff, title, body, prompts) is rendered as plain text (`<textarea>`, `<pre>`,
  `DiffViewer`), never HTML / Markdown — `security`.
- `src/vendor/ui/nav.ts` is vendored; one entry is added deliberately (M5 Project Context precedent), nothing else
  in `src/vendor/ui/**` changes.
- Tests mock the LLM: unit tests use hand-written fake ports and a fake `LLMProvider`; `it` tests use
  `buildApp({ config, db, overrides: { llm: { openrouter: fake } } })`. `eval:sensitivity` is never called from a test or CI.
- `verify:l06` is a `vitest run <paths>` script; it is not a `test:unit` / `test:integration` script (INSIGHTS
  open question 2026-11-21 concerns those only).

## Steps

Lanes: `contracts` (S1) first. Then the `server` lane (T1 → S2 … S10) and the `client` lane (S11 … S18) run in
parallel in the same working tree; their files do not overlap. Inside the server lane, S8 (Promote) touches only
the agents module and may run at any point after S1.

### S1. Contracts: eval shapes in both `@devdigest/shared` copies
- Package / layer: contracts
- ACs: server AC-55 (copy test), and the shapes every other AC returns (server AC-1, 7, 16, 17, 21, 29, 31–37; client all)
- Context: server AC-55 "The contract test SHALL fail WHEN any file under `server/src/vendor/shared` differs from its
  copy under `client/src/vendor/shared`. Verify: read both trees from `server/`; identical file lists and bytes."
  Root `AGENTS.md`: two copies, change both. INSIGHTS 2026-11-28: `.default()` makes fields required in `z.infer` —
  none on response shapes. Keep `EvalRun` / `EvalPerTrace` / `EvalOwnerKind` in `knowledge.ts` (used by
  `server/test/contracts.test.ts:141`).
- Agent: implementer — Lane: contracts
- Files: `server/src/vendor/shared/contracts/eval.ts` (new), `server/src/vendor/shared/contracts/eval-ci.ts`,
  `server/src/vendor/shared/contracts/knowledge.ts`, `server/src/vendor/shared/index.ts`, and the same four paths
  under `client/src/vendor/shared/`; `server/test/eval-contract-copies.test.ts` (new)
- Do:
  - Remove from `eval-ci.ts`: `EvalCaseInput`, `EvalRunRecord`, `EvalRunResult`, `EvalTrendPoint`, `EvalDashboard`
    (and the now-unused `EvalRun` import). Remove `EvalCase` from `knowledge.ts`. Update the barrel comment and add
    `export * from './contracts/eval.js';`.
  - New `contracts/eval.ts` (imports `Severity`, `Finding` from `findings.js`, `Provider`, `ReviewStrategy` from
    `knowledge.js`):
    - `EvalCaseKind = z.enum(['must_find','must_not_flag'])`; `EvalCaseStatus = z.enum(['draft','active'])`;
      `EvalRunScope = z.enum(['suite','case','sensitivity'])`; `EvalRunStatus = z.enum(['running','done','failed'])`;
      `EvalCaseResultStatus = z.enum(['pending','pass','fail','error'])`.
    - `EvalExpectation = z.object({ file: z.string().min(1), start_line: z.number().int().min(1), end_line:
      z.number().int().min(1).optional(), severity: Severity.optional(), category: z.string().optional(), title:
      z.string().optional() }).refine(e => e.end_line === undefined || e.end_line >= e.start_line, { message:
      'end_line must be ≥ start_line', path: ['end_line'] })`.
    - `EvalExpectations = z.array(EvalExpectation).min(1).max(20)`.
    - `EvalCaseMeta = z.object({ title: z.string(), body: z.string() })`.
    - `EvalCaseInput` (POST body) = `{ name: z.string().min(1).max(200), kind: EvalCaseKind, status:
      EvalCaseStatus.optional(), input_diff: z.string(), input_meta: EvalCaseMeta, expected_output: EvalExpectations,
      notes: z.string().max(5000).nullish(), source_finding_id: z.string().uuid().nullish() }`.
    - `EvalCasePatch` = all of `name, kind, status, input_diff, input_meta, expected_output, notes` optional.
    - `EvalCaseDraft` = `EvalCaseInput` fields (with `status` required) + `owner_id: z.string()`.
    - `EvalCaseLastResult = { run_id, run_scope: EvalRunScope, status: EvalCaseResultStatus.exclude(['pending']),
      expected_count: int, predicted_count: int, ran_at: string, duration_ms: int.nullable(), cost_usd: number.nullable() }`.
    - `EvalCase = { id, owner_id, name, kind, status, version: int, input_diff, input_meta, expected_output:
      z.array(EvalExpectation), notes: string.nullable(), source_finding_id: string.nullable(), created_at,
      updated_at, last_result: EvalCaseLastResult.nullable() }`.
    - `EvalMetrics = { recall, precision, grounding_pass_rate: number.nullable() each, invalid_citations,
      unlabeled_count, cases_passed, cases_scored, cases_errored: int }`.
    - `EvalSnapshotSkill = { id, name, version: int, body: string, type: string.nullish(), description: string.nullish() }`
      (exactly the fields `formatSkills` reads — check `SkillPromptInput` in `reviewer-core/src/prompt.ts`).
    - `EvalConfigSnapshot = { provider: Provider, model, system_prompt, strategy: ReviewStrategy, skills:
      z.array(EvalSnapshotSkill) }`.
    - `EvalRunSummary = { id, agent_id, agent_name: string.nullish(), scope: EvalRunScope, label: string.nullable(),
      status: EvalRunStatus, error: string.nullable(), started_at, finished_at: string.nullable(), provider, model,
      agent_version: int, dataset_version: string, case_count: int, metrics: EvalMetrics.nullable(), cost_usd:
      number.nullable(), duration_ms: int.nullable() }`.
    - `EvalDroppedFinding = { finding: Finding, reason: string }`.
    - `EvalCaseResult = { case_id, position: int, name, kind, version: int, expectations: z.array(EvalExpectation),
      status: EvalCaseResultStatus, error: string.nullable(), predictions: z.array(Finding), dropped:
      z.array(EvalDroppedFinding), matched: z.array(int)` (indexes of matched `must_find` expectations, or of
      `must_not_flag` ranges hit) `, expected_count, predicted_count: int, cost_usd: number.nullable(), duration_ms:
      int.nullable() }`.
    - `EvalRunDetail = EvalRunSummary.extend({ config: EvalConfigSnapshot, cases: z.array(EvalCaseResult) })`.
    - `EvalSkipReason = z.enum(['no_eval_cases','eval_run_in_progress','not_configured','too_many_eval_cases'])`;
      `EvalRunAllResult = { started: z.array(EvalRunSummary), skipped: z.array({ agent_id, agent_name, reason: EvalSkipReason }) }`.
    - `EvalTrendPoint = { run_id, started_at, recall, precision, grounding_pass_rate: number.nullable() }`.
    - `EvalMetricDeltas = { recall, precision, grounding_pass_rate: number.nullable()` (latest − previous, as
      fractions) `, invalid_citations, cases_passed: int.nullable() }`.
    - `EvalAlertMetric = z.enum(['recall','precision','grounding_pass_rate'])`;
      `EvalAlert = { metric: EvalAlertMetric, drop_points: number, agent_version: int }`.
    - `EvalDays = z.enum(['7','30','90'])`; `EvalSummaryQuery = z.object({ days: EvalDays.optional() })`.
    - `EvalAgentSummary = { agent: { id, name, provider, model, version: int }, days: int, active_case_count: int,
      latest: EvalRunSummary.nullable(), previous: EvalRunSummary.nullable(), deltas: EvalMetricDeltas.nullable(),
      trend: z.array(EvalTrendPoint), runs: z.array(EvalRunSummary), alert: EvalAlert.nullable() }`.
    - `EvalDashboardRow = { agent_id, name, provider, model, enabled: boolean, active_case_count: int, latest:
      EvalRunSummary.nullable(), sparkline: z.array(z.number()) }`; `EvalDashboard = { agents: z.array(EvalDashboardRow),
      recent_runs: z.array(EvalRunSummary) }`.
    - Export the `z.infer` type next to each schema.
  - Copy all four files byte-for-byte to the client copy.
  - `test/eval-contract-copies.test.ts`: walk `src/vendor/shared` and `../client/src/vendor/shared` with `node:fs`
    (relative to the test file), assert identical sorted relative file lists and identical bytes per file; plus one
    parse case: `EvalExpectation` rejects `end_line < start_line`, `EvalExpectations` rejects `[]` and 21 items.
- Tests: with the step — `server/test/eval-contract-copies.test.ts`
- Skills: zod
- Depends on: —
- Check: `scripts/check.sh contracts` · `scripts/check.sh server typecheck test -- test/eval-contract-copies.test.ts test/contracts.test.ts` · `scripts/check.sh reviewer-core typecheck` · `scripts/check.sh client typecheck`

### T1. Tests first — eval domain and sensitivity check (pure)
- Package / layer: server / domain tests
- ACs: server AC-10, AC-11, AC-12, AC-18, AC-36, AC-42, AC-43, AC-44, AC-45, AC-46, AC-52 (check logic)
- Context:
  - AC-10 diff that does not parse into ≥ 1 file with ≥ 1 hunk → `invalid_diff`. AC-11 diff > 100,000 chars → `case_diff_too_large`.
  - AC-12 expectation file not in the diff, or its range intersects no new-side line of that file's hunks →
    `expectation_not_in_diff` naming the index ("one-hunk diff; line outside → error with index 0").
  - AC-18 same dataset version for the same `(id, version)` pairs in any order; different after one version bump.
  - AC-36 alert when latest done suite run is ≥ 1 point lower than the previous on recall / precision / grounding:
    0.93 → 0.91 precision → `{ metric: 'precision', drop_points: 2, agent_version: 7 }`; 0.5-pt drop → `null`.
    Open question 3 default: largest drop wins; ties recall > precision > grounding.
  - AC-42 same file + overlapping lines → matched; same file adjacent → not; other file same lines → not.
  - AC-43 a set with precision 1.0; add one prediction overlapping a `must_not_flag` range → precision < 1.0.
  - AC-44 recall = matched must_find expectations / all must_find expectations; precision = TP / (TP + FP); each
    `null` when its denominator is 0. AC-45 grounding = predictions / (predictions + dropped) over scored cases,
    `invalid_citations` = dropped; `null` when both 0 ("3 kept, 1 dropped → 0.75 and 1").
  - AC-46 a `must_find` case passes when every expectation matched; a `must_not_flag` case when no prediction overlaps.
  - AC-52 `changed` equal to `baseline` on every metric → fail "changed_equals_baseline"; `bad` recall not lower
    than `baseline` recall → fail "bad_not_worse"; both checks can fail together.
  - Definitions: Overlap = exact path and `max(a.start,b.start) ≤ min(a.end,b.end)`; `end_line` defaults to
    `start_line`; TP = prediction overlapping a `must_find` expectation; FP = prediction overlapping a
    `must_not_flag` range; anything else unlabeled (does not lower precision).
- Agent: test-writer (tdd) — Lane: server
- Files: `server/test/eval-domain.test.ts` (new), `server/test/eval-sensitivity-check.test.ts` (new)
- Do: write failing tests against these exports of `server/src/modules/eval/domain.ts` (signatures are fixed by
  this plan; S3 implements them):
  - `overlaps(a: Range, b: Range): boolean` where `Range = { file: string; start_line: number; end_line?: number }`.
  - `validateCase(input: { input_diff: string; expected_output: EvalExpectation[] }, parse: (raw: string) =>
    UnifiedDiff): CaseValidationError | null` with `CaseValidationError = { code: 'invalid_diff' |
    'case_diff_too_large' | 'expectation_not_in_diff'; index?: number; message: string }`. Use
    `parseUnifiedDiff` from `src/adapters/git/diff-parser.ts` as `parse` in the test.
  - `datasetVersion(cases: readonly { id: string; version: number }[]): string` (8 lowercase hex chars).
  - `scoreCase(kind: EvalCaseKind, expectations: EvalExpectation[], predictions: Finding[], droppedCount: number):
    CaseScore` with `CaseScore = { status: 'pass' | 'fail'; matched: number[]; tp: number; fp: number; unlabeled:
    number; expectedCount: number; predictedCount: number; mustFindTotal: number; mustFindMatched: number; dropped: number }`.
  - `aggregateMetrics(scores: CaseScore[], erroredCount: number): EvalMetrics`.
  - `metricDeltas(latest: EvalMetrics | null, previous: EvalMetrics | null): EvalMetricDeltas | null`.
  - `regressionAlert(latest: { metrics: EvalMetrics; agent_version: number } | null, previous: { metrics: EvalMetrics } | null): EvalAlert | null`.
  - `checkSensitivity(rows: { baseline: EvalMetrics; changed: EvalMetrics; bad: EvalMetrics }): { ok: boolean; failures: ('changed_equals_baseline' | 'bad_not_worse')[] }`
    (in `eval-sensitivity-check.test.ts`). Equality over recall, precision, grounding_pass_rate, invalid_citations;
    `bad_not_worse` also when either recall is `null`.
  Name each test with its AC-ID. Plain unit tests, no doubles.
- Tests: these files are the step's output; S3 must not modify them
- Skills: onion-architecture
- Depends on: S1
- Check: `scripts/check.sh server test -- test/eval-domain.test.ts test/eval-sensitivity-check.test.ts` (expected to FAIL until S3)

### S2. Schema and migrations (additive 0021, drops 0022)
- Package / layer: server / db
- ACs: server AC-7, AC-15, AC-17, AC-24, AC-28 (storage they need)
- Context: AC-15 deleting a case keeps every past run's frozen snapshot (so `eval_runs.case_id` with `ON DELETE
  CASCADE` must go). AC-17 a run stores frozen cases, dataset version, agent version, config snapshot. AC-24 one
  `running` run per agent. `server/INSIGHTS.md` 2026-11-28: a drop + add in one `db:generate` triggers an
  interactive rename prompt that fails in a non-TTY shell → **two generates**. Never edit an applied migration.
- Agent: implementer — Lane: server
- Files: `server/src/db/schema/eval.ts`, `server/src/db/migrations/0021_eval_pipeline_add.sql` (generated),
  `server/src/db/migrations/0022_eval_pipeline_drop.sql` (generated), `server/src/db/migrations/meta/*` (generated)
- Do:
  1. **Additive change**, then `cd server && pnpm db:generate --name eval_pipeline_add`:
     - `eval_cases` add: `kind text enum(must_find,must_not_flag) not null default 'must_find'`, `status text
       enum(draft,active) not null default 'active'`, `version integer not null default 1`, `source_finding_id uuid`
       (no FK: findings can be deleted), `created_at` / `updated_at timestamptz not null default now()`; indexes
       `eval_cases_owner_idx (workspace_id, owner_kind, owner_id)`, unique `eval_cases_source_finding_uq
       (source_finding_id)` (NULLs allowed many times).
     - `eval_runs`: make `case_id` nullable (keep the column for now); add `workspace_id uuid not null → workspaces
       cascade`, `agent_id uuid not null` (no FK, like `owner_id`), `scope text enum(suite,case,sensitivity) not
       null`, `label text`, `status text enum(running,done,failed) not null default 'running'`, `error text`,
       `finished_at timestamptz`, `provider text not null`, `model text not null`, `agent_version integer not null`,
       `dataset_version text not null`, `config_snapshot jsonb not null`, `case_count integer not null`,
       `grounding_pass_rate double precision`, `invalid_citations integer`, `unlabeled_count integer`,
       `cases_passed integer`, `cases_scored integer`, `cases_errored integer`. Keep `ran_at` (= started time),
       `recall`, `precision`, `duration_ms`, `cost_usd`. Indexes `eval_runs_agent_ran_idx (agent_id, ran_at desc)`,
       `eval_runs_ws_ran_idx (workspace_id, ran_at desc)`, partial unique `eval_runs_one_running_per_agent (agent_id)
       WHERE status = 'running'`.
     - new `eval_run_results`: `id uuid pk`, `run_id uuid not null → eval_runs cascade`, `case_id uuid not null` (no
       FK), `position integer not null`, `case_version integer not null`, `case_snapshot jsonb not null` (name, kind,
       input_diff, input_meta, expected_output), `status text enum(pending,pass,fail,error) not null default
       'pending'`, `error text`, `predictions jsonb`, `dropped jsonb`, `matched jsonb`, `expected_count integer not
       null`, `predicted_count integer`, `cost_usd double precision`, `duration_ms integer`, `finished_at
       timestamptz`; unique `(run_id, position)`, index `eval_run_results_case_idx (case_id, finished_at desc)`.
     - The `NOT NULL` columns without defaults on `eval_runs` assume the table is empty (no code ever wrote it);
       before migrating a long-lived dev DB, `SELECT count(*) FROM eval_runs` must be 0 (main session).
  2. **Drop change**, then `pnpm db:generate --name eval_pipeline_drop`: remove `eval_runs.case_id`,
     `actual_output`, `pass`, `citation_accuracy` from the schema. Nothing else in this generate.
  3. Read both SQL files: 0021 has only `ADD COLUMN` / `CREATE` / `ALTER … DROP NOT NULL`; 0022 has only `DROP`.
     If drizzle-kit prompts anyway, stop and report (do not hand-write SQL).
- Tests: none of its own (covered by the `it` tests of S7/S9, which apply all migrations)
- Skills: drizzle-orm-patterns, postgresql-table-design
- Depends on: S1 (lane order only)
- Check: `scripts/check.sh server typecheck` · `cd server && pnpm db:generate` (must print "No schema changes")

### S3. Eval domain, constants and `ConflictError`
- Package / layer: server / domain
- ACs: server AC-10, AC-11, AC-12, AC-18, AC-36, AC-42–AC-46, AC-52 (logic), AC-1 (diff text built from a PR patch)
- Context: T1's AC list and signatures (above). Domain is pure: no `Date`, no `node:crypto`, no import of
  `adapters/`; `parse` is an argument. INSIGHTS 2026-11-29: check the 100,000-char limit **before** parsing; no regex
  over raw text other than the parser's per-line match. Scoring limitations are on purpose (severity/category/title
  never affect a match; unlabeled predictions do not lower precision).
- Agent: implementer — Lane: server
- Files: `server/src/modules/eval/domain.ts` (new), `server/src/modules/eval/constants.ts` (new),
  `server/src/platform/errors.ts`
- Do:
  - `constants.ts`: `MAX_CASE_DIFF_CHARS = 100_000`, `MAX_EXPECTATIONS = 20`, `MAX_SUITE_CASES = 50`,
    `MAX_HISTORY_RUNS = 50`, `DASHBOARD_RECENT_RUNS = 20`, `SPARKLINE_POINTS = 10`, `DEFAULT_SUMMARY_DAYS = 30`,
    `ALERT_DROP_POINTS = 1`, `EVAL_REVIEW_MAX_OUTPUT_TOKENS = 16_384` and `EVAL_DEFAULT_STRATEGY = 'single-pass'`
    (mirrors of `reviews/constants.ts:12,24`; comment says so), `EVAL_TASK_LINE` (fixed text, e.g. "Review this
    change." — never built from case text), `EVAL_PR_AUTHOR = 'eval-case'`, `INTERRUPTED_ERROR = 'interrupted'`.
  - `domain.ts`: the T1 signatures, plus:
    - `normalizeExpectation(e): Required<Pick<…,'file'|'start_line'|'end_line'>> & …` (`end_line ?? start_line`).
    - `patchToUnifiedDiff(path: string, patch: string): string` → `diff --git a/<p> b/<p>\n--- a/<p>\n+++ b/<p>\n<patch>\n`.
    - `draftFromFinding(input: { finding: Finding & { accepted_at, dismissed_at }; prTitle: string; prBody: string |
      null; patch: string; agentId: string }): Omit<EvalCaseDraft, never>` — kind/status per AC-1/AC-2, one
      expectation copied from the finding, `name` = finding title cut to 200 chars, meta `{ title, body: body ?? '' }`,
      `source_finding_id` = finding id.
    - `caseStatusOnCreate(input, sourceDismissed: boolean): EvalCaseStatus` — AC-8 (`draft` when the source finding is
      dismissed, else `input.status ?? 'active'`; AC-9 manual → body status or `active`).
    - `startBlockReason(args: { hasRunning: boolean; activeCount: number }): EvalSkipReason | null` (order:
      `eval_run_in_progress`, `no_eval_cases`, `too_many_eval_cases`) — reused by suite start and run-all.
    - `sumKnownCosts(costs: (number | null)[]): number | null` (rounded to 10 decimals; `null` when none known).
    - `trendPoints(runs, sinceIso)`, `sparkline(runs)` (recall of the last `SPARKLINE_POINTS` done suite runs, oldest
      first, nulls dropped).
    - FNV-1a 32-bit for `datasetVersion` over `id:version` lines sorted by id.
  - `platform/errors.ts`: `export class ConflictError extends AppError { constructor(code: string, message: string,
    details?: unknown) { super(code, message, 409, details); } }`.
- Tests: existing (tdd): `server/test/eval-domain.test.ts`, `server/test/eval-sensitivity-check.test.ts` — do not modify;
  add new cases for `patchToUnifiedDiff`, `draftFromFinding`, `caseStatusOnCreate` (AC-8 unit) in a new file
  `server/test/eval-draft-domain.test.ts`
- Skills: onion-architecture
- Depends on: T1, S1
- Check: `scripts/check.sh server typecheck deps test -- test/eval-domain.test.ts test/eval-sensitivity-check.test.ts test/eval-draft-domain.test.ts`

### S4. Eval ports, repository, and the reviews read for drafts
- Package / layer: server / ports + repository
- ACs: server AC-1–AC-4, AC-6, AC-7, AC-14–AC-17, AC-21, AC-24, AC-28, AC-29, AC-32–AC-34, AC-37, AC-38
- Context: AC-16 latest result from any scope per case (pass / fail / error; ignore `pending`). AC-32 ≤ 50 runs
  newest first. AC-37 one row per agent with ≥ 1 case; 20 newest runs across agents. AC-38 everything scoped by
  `workspace_id`. AC-24 the partial unique index raises on a second `running` insert → the repository maps Postgres
  `23505` on `eval_runs_one_running_per_agent` to a domain-level result (`{ conflict: true }`), not an HTTP error.
  Rows stop at the repository (mappers private). A module writes only its own tables; the finding read goes in the
  reviews repository.
- Agent: implementer — Lane: server
- Files: `server/src/modules/eval/ports.ts` (new), `server/src/modules/eval/repository.ts` (new),
  `server/src/modules/reviews/repository/review.repo.ts`, `server/src/modules/reviews/repository.ts`
- Do:
  - `ports.ts` (types from `@devdigest/shared` / `domain.ts` only):
    - `EvalCaseStore`: `listForAgent(ws, agentId): Promise<EvalCase[]>` (newest first, `last_result` filled from
      `eval_run_results`), `get(ws, id)`, `bySourceFinding(ws, findingId): Promise<{ id: string; owner_id: string } |
      undefined>`, `insert(ws, agentId, values): Promise<EvalCase>` (version 1), `update(ws, id, patch): Promise<EvalCase
      | undefined>` (version + 1, `updated_at` = now), `remove(ws, id): Promise<boolean>`, `activeForAgent(agentId):
      Promise<EvalCase[]>`, `countByAgent(ws): Promise<{ agentId: string; total: number; active: number }[]>`.
    - `EvalRunStore`: `hasRunning(agentId): Promise<boolean>`, `startRun(values: NewEvalRun, frozen: FrozenCase[]):
      Promise<{ run: EvalRunSummary } | { conflict: true }>` (one transaction: run row + one `pending` result row per
      frozen case), `saveCaseResult(runId, position, result: CaseResultWrite): Promise<void>`, `finishRun(runId,
      values: { status: 'done' | 'failed'; error: string | null; metrics: EvalMetrics | null; costUsd; durationMs;
      finishedAt }): Promise<void>` (only `WHERE status = 'running'`), `getDetail(ws, runId): Promise<EvalRunDetail |
      undefined>`, `listForAgent(ws, agentId, limit)`, `listSince(ws, agentId, sinceIso)`, `latestDoneSuite(ws,
      agentId, n)`, `recent(ws, limit)` (with `agent_name` filled through the agents port in the service, not a join),
      `failInterrupted(now): Promise<number>`.
    - `FindingSource.findingForEvalDraft(ws, findingId): Promise<{ finding: FindingRecord; agentId: string | null;
      prId: string } | undefined>`.
    - `EvalPulls = { getById(ws, id): Promise<{ title: string; body: string | null } | undefined>;
      filesAndCommits(prId): Promise<{ files: PrFile[] }> }`.
    - `EvalAgents = { getById(ws, id): Promise<Agent | undefined>; list(ws): Promise<Agent[]> }`.
    - `EvalSkills = { effectiveSkills(agentId): Promise<EffectiveSkill-like[]> }` (declare the fields used; import
      `EffectiveSkill` from `../skills/index.js` only as a type).
    - `LlmResolver = (provider: Provider) => Promise<LLMProvider>`, `DiffParser = (raw: string) => UnifiedDiff`,
      `Clock = () => Date`, `Logger = { info(obj, msg); warn(obj, msg); error(obj, msg) }`.
    - `FrozenCase`, `NewEvalRun`, `CaseResultWrite` declared in `domain.ts` if a domain function uses them, else here.
  - `repository.ts`: `EvalRepository implements EvalCaseStore, EvalRunStore` over `t.evalCases`, `t.evalRuns`,
    `t.evalRunResults`; `owner_kind = 'agent'` always; every read filters `workspace_id`; `last_result` = newest
    non-`pending` result per case (`DISTINCT ON (case_id) … ORDER BY case_id, finished_at DESC`); JSON columns parsed
    with the contract schemas at the boundary.
  - `review.repo.ts` + `reviews/repository.ts` facade: `findingForEvalDraft(workspaceId, findingId)` — join
    `findings → reviews` on `reviews.workspace_id = workspaceId`, returns the `FindingRecord` mapper already used by
    `setFindingAccepted` plus `reviews.agent_id`, `reviews.pr_id`.
- Tests: none of its own (the repository is proven by the `it` tests in S7)
- Skills: onion-architecture, drizzle-orm-patterns
- Depends on: S2, S3
- Check: `scripts/check.sh server typecheck deps`

### S5. Eval service — drafts and case CRUD
- Package / layer: server / service
- ACs: server AC-1–AC-14, AC-15 (delete), AC-16, AC-38
- Context:
  - AC-1 accepted finding → unsaved draft `must_find` / `active`, owner = review's agent, one expectation copied
    (file, start/end, severity, category, title), input diff = that file's diff from the PR, meta = PR title + body,
    `source_finding_id`; writes no row. AC-2 dismissed → `must_not_flag` / `draft`.
  - AC-3 neither → 409 `finding_not_triaged`. AC-4 review without agent → 409 `finding_has_no_agent`. AC-5 PR file
    patch missing → 409 `diff_unavailable` (unit). AC-6 case with that `source_finding_id` exists → 409
    `eval_case_exists`, `details = { case_id, owner_id }` (Open question 2).
  - AC-7 create → version 1. AC-8 source finding dismissed → stored `draft` whatever the body says (unit). AC-9 manual
    → stored as given, status `active`. AC-10–AC-12 → 422 codes (domain `validateCase`; `UnprocessableError(code,
    message, { index })`). AC-13 malformed expectations → 422 `validation_error` (route schema). AC-14 PATCH re-runs
    AC-10–AC-13 on the merged case, version + 1. AC-38 unknown / other-workspace agent, case, finding → 404.
  - Order in `draftFromFinding`: finding (404) → triage (AC-3) → agent (AC-4) → existing case (AC-6) → PR + patch (AC-5).
- Agent: implementer — Lane: server
- Files: `server/src/modules/eval/service.ts` (new), `server/test/eval-service.test.ts` (new; the cases part)
- Do: `EvalService` with `constructor(private deps: EvalServiceDeps)`; `EvalServiceDeps = { cases: EvalCaseStore;
  runs: EvalRunStore; findings: FindingSource; pulls: EvalPulls; agents: EvalAgents; skills: EvalSkills; llm:
  LlmResolver; parseDiff: DiffParser; clock: Clock; logger: Logger }`. Methods: `draftFromFinding(ws, findingId)`,
  `listCases(ws, agentId)`, `createCase(ws, agentId, input)` (when `source_finding_id` is set: load it through
  `findings`, 404 if missing in workspace, AC-6 check, AC-8 status), `updateCase(ws, caseId, patch)`,
  `deleteCase(ws, caseId)`. Agent existence through `agents.getById` (404).
- Tests: with the step — `server/test/eval-service.test.ts` (`describe('cases')`): AC-5 (pulls fake returns no
  files → `diff_unavailable`), AC-8 (dismissed source, body `active` → stored `draft`), AC-6 details carry
  `case_id` + `owner_id`. Hand-written in-memory fakes in a `test/helpers/eval-fakes.ts` (new) shared with S6.
- Skills: onion-architecture
- Depends on: S4
- Check: `scripts/check.sh server typecheck deps test -- test/eval-service.test.ts`

### S6. Eval service — run orchestration (suite, case, run-all, sensitivity, reads)
- Package / layer: server / service
- ACs: server AC-17–AC-37, AC-47, AC-49 (service side)
- Context:
  - AC-17 202 `suite` run `running` with frozen active cases (id, version, name, kind, diff, meta, expectations),
    dataset version, agent version, config snapshot (provider, model, system prompt, strategy, effective skill ids and
    versions). AC-19 every case is scored against its frozen copy (edit / delete mid-run changes nothing).
  - AC-20 review each case through `reviewPullRequest` with snapshot system prompt, model, strategy, skill bodies,
    the case diff and case PR meta; **no** repo map, callers, project context (`specs`), intent or memory. Task line
    is `EVAL_TASK_LINE`; case name / notes / expectations never enter the prompt.
  - AC-21 when all cases finish → `done` with recall, precision, grounding pass rate, invalid citations, unlabeled,
    passed / scored / errored, total cost (`sumKnownCosts`), duration. AC-26 one case fails → that case `error` with
    reason, continue, excluded from metrics. AC-27 all fail → `failed`. AC-47 exactly one review per scored case,
    no LLM call while scoring.
  - AC-22 no active case → 409 `no_eval_cases`. AC-23 > 50 active → 409 `too_many_eval_cases`, no LLM call. AC-24
    a `running` run of that agent → 409 `eval_run_in_progress` for suite **and** case start (also when the insert hits
    the partial unique index). AC-25 resolver throws `NotConfiguredError` → 409 `not_configured`, **no run stored**
    (resolve the LLM before `startRun`).
  - AC-29 `case` run freezes one case, draft allowed, same snapshot fields. AC-30 `case` and `sensitivity` runs never
    feed trend / alert / deltas / dashboard latest / sparkline; history lists them with scope.
  - AC-31 run-all: a `suite` run per **enabled** agent with ≥ 1 active case; skipped agents with reason
    (`no_eval_cases`, `eval_run_in_progress`, `not_configured`, `too_many_eval_cases`); agents with zero cases at all
    are listed as skipped `no_eval_cases` too.
  - AC-32 history ≤ 50 newest first. AC-33 detail = summary + config snapshot (with system prompt) + per case: frozen
    name / kind / expectations, predictions, dropped with reasons, matched, pass / fail / error, cost.
  - AC-34 summary (`days` default 30): latest done suite metrics, deltas vs previous done suite run, trend oldest
    first, runs of the range (any scope, newest first, ≤ 50), active case count, alert (AC-36). AC-37 dashboard.
  - Non-functional: cases of one run go one after another; no DB transaction across an LLM call; cost `null` when none
    known.
- Agent: implementer — Lane: server
- Files: `server/src/modules/eval/service.ts`, `server/test/eval-service.test.ts` (the runs part),
  `server/test/helpers/eval-fakes.ts`
- Do:
  - `startSuiteRun(ws, agentId)`, `startCaseRun(ws, caseId)`, `startSensitivityRun(ws, agentId, { label: string;
    systemPrompt: string; provider: 'openrouter'; model: string })` (scope `sensitivity`, `label =
    'sensitivity:<label>'`) all go through one private `start(ws, agent, frozenCases, scope, overrides)` that:
    checks `runs.hasRunning` (AC-24) → (suite only) count / limit (AC-22, AC-23 via `startBlockReason`) → resolves
    `llm(provider)` (AC-25; rethrow `NotConfiguredError`) → builds `EvalConfigSnapshot` (agent provider / model /
    system_prompt / `strategy ?? EVAL_DEFAULT_STRATEGY`, effective skills mapped to `EvalSnapshotSkill`) → freezes
    cases (deep copy) → `datasetVersion` → `runs.startRun` (`{ conflict }` → `ConflictError('eval_run_in_progress')`)
    → launches `void this.execute(…).catch(log)` and returns `{ run, completion: Promise<void> }`. The route returns
    `run` only; tests and the sensitivity script await `completion`.
  - `execute(runId, frozen, snapshot, llm)`: for each case in order: `parseDiff(case.input_diff)` →
    `reviewPullRequest({ systemPrompt, model, diff, llm, strategy, maxTokens: EVAL_REVIEW_MAX_OUTPUT_TOKENS,
    ...(skills.length ? { skills: formatSkills(skills) } : {}), ...(meta.body ? { prDescription: meta.body } : {}),
    prMeta: { title: meta.title, author: EVAL_PR_AUTHOR }, task: EVAL_TASK_LINE })` → `scoreCase(kind, expectations,
    outcome.review.findings, outcome.dropped.length)` → `runs.saveCaseResult`. A thrown error stores `status: 'error'`
    with `error = err.message` (cut to 500 chars) and continues. Then `aggregateMetrics` → `finishRun` (`failed` with
    error `all_cases_failed` when every case errored). An unexpected throw outside a case → `finishRun('failed',
    message)`.
  - `runAll(ws)`: for each agent of `agents.list(ws)` with `enabled`: try `startSuiteRun`; map `ConflictError` /
    `NotConfiguredError` codes to `EvalSkipReason`; returns `EvalRunAllResult`.
  - Reads: `getRun(ws, id)` (404), `listRuns(ws, agentId)` (agent 404; ≤ 50), `agentSummary(ws, agentId, days)` (uses
    `clock()` for the window; domain `metricDeltas`, `regressionAlert`, `trendPoints`), `dashboard(ws)` (rows from
    `cases.countByAgent` ∩ `agents.list`, latest + sparkline from `latestDoneSuite(…, SPARKLINE_POINTS)`, recent
    from `runs.recent(ws, 20)` with agent names filled from the agents list), `reapInterrupted()` → `runs.failInterrupted(clock())`.
  - Import `reviewPullRequest`, `formatSkills` from `@devdigest/reviewer-core` (ring 0, as `run-executor.ts` does).
- Tests: with the step — `server/test/eval-service.test.ts` (`describe('runs')`), each named with its AC:
  AC-19 (scripted fake LLM awaits a promise; the test edits and deletes the case in the fake store, releases; the
  stored result used the original expectation), AC-20 (recording fake `LLMProvider`: system prompt equals the snapshot;
  user prompt has no `Repo map` / `Project context` / callers / intent section — match on the section headings
  `assemblePrompt` emits, read them from `reviewer-core/src/prompt.ts`; and no case name in any message), AC-23 (51
  fake cases → `too_many_eval_cases`, 0 LLM calls), AC-24 (fake store reports a running run → error for suite and
  case start), AC-25 (resolver throws `NotConfiguredError` → error, `startRun` never called), AC-26 (throws on case 2
  of 3 → 2 scored, 1 errored, `done`), AC-27 (always throws → `failed`), AC-31 (three fake agents ok / no cases /
  running → one started, two skipped with reasons), AC-47 (counting single-pass fake over 8 cases → 8 calls; the
  scorer takes no provider). Fake LLM returns a canned structured `Review` whose findings cite lines inside the case
  diff (so they survive the gate) plus one off-diff finding where a test needs a dropped one.
- Skills: onion-architecture
- Depends on: S5
- Check: `scripts/check.sh server typecheck deps test -- test/eval-service.test.ts`

### S7. Eval routes, container wiring, registry, boot reaper, integration tests
- Package / layer: server / routes + composition root
- ACs: server AC-1–AC-4, AC-6, AC-7, AC-9, AC-13–AC-17, AC-21, AC-22, AC-28–AC-30, AC-32–AC-35, AC-37, AC-38, AC-57
- Context: Routes (spec Module interactions): `POST /findings/:id/eval-case-draft` (200 `EvalCaseDraft`);
  `GET /agents/:id/eval-cases` (200 `EvalCase[]`); `POST /agents/:id/eval-cases` (201 `EvalCase`, body
  `EvalCaseInput`); `PATCH /eval-cases/:id` (200, body `EvalCasePatch`); `DELETE /eval-cases/:id` (200 `OkResponse`);
  `POST /eval-cases/:id/run` (202 `EvalRunSummary`); `POST /agents/:id/eval-runs` (202 `EvalRunSummary`);
  `GET /agents/:id/eval-runs` (200 `EvalRunSummary[]`); `POST /eval-runs/run-all` (202 `EvalRunAllResult`);
  `GET /eval-runs/:id` (200 `EvalRunDetail`); `GET /evals/agents/:id?days=` (200 `EvalAgentSummary`, querystring
  `EvalSummaryQuery`; AC-35 `days=5` → 422 `validation_error`, absent → 30); `GET /evals/dashboard` (200
  `EvalDashboard`). Run-starting POSTs have **no body schema** (INSIGHTS 2026-11-26). AC-28 reaper on boot (Open
  question 1). AC-57 with Docker: all migrations applied, 2xx from `GET /agents/:id/eval-cases` and `GET
  /evals/dashboard`; without Docker the file is skipped (`describe.skip`, `test/integration.it.test.ts:11`).
- Agent: implementer — Lane: server
- Files: `server/src/modules/eval/routes.ts` (new), `server/src/modules/eval/index.ts` (new: exports
  `EvalService` type only if another module needs it — otherwise just the public types), `server/src/modules/index.ts`,
  `server/src/platform/container.ts`, `server/src/server.ts`, `server/test/eval-cases.it.test.ts` (new),
  `server/test/eval-runs.it.test.ts` (new)
- Do:
  - `container.ts`: `get evalService()` building `new EvalService({ cases: repo, runs: repo, findings:
    this.reviewRepo, pulls: this.pullStore, agents: this.agentsRepo, skills: this.skillsService, llm: (p) =>
    this.llm(p), parseDiff: this.parseDiff, clock: () => new Date(), logger })` with `repo = new EvalRepository(this.db)`
    cached; logger: the container's job logger or a pino-compatible sink passed the way other services get one
    (look at `briefService` wiring at `container.ts:250`).
  - `routes.ts`: thin handlers as listed; params via `IdParams` (uuid); `days` parsed to a number in the service
    (`Number(q.days ?? DEFAULT_SUMMARY_DAYS)`); 202 via `reply.code(202)` in the route.
  - `modules/index.ts`: one import + one entry `eval: evalRoutes`.
  - `server.ts`: after the agent-run reaper, `await app.container.evalService.reapInterrupted()` in its own
    try/catch with a log line (non-fatal), same comment style.
- Tests: with the step —
  - `server/test/eval-cases.it.test.ts` (Docker-gated): AC-1 (seeded PR with a stored file patch, review with
    agent, accepted finding → draft body; `eval_cases` count unchanged), AC-2, AC-3, AC-4 (`agent_id` null), AC-6
    (create then draft again → 409 + `details.case_id`), AC-7 (201, `version: 1`, row), AC-9 (manual two-file diff),
    AC-13 (four bad bodies → 422 each), AC-14 (PATCH → `version: 2`, GET shows it), AC-16 (two cases, one run over one
    → one result, one `null`), AC-38 (random uuids → 404 on each route family), AC-57 (`GET /agents/:id/eval-cases`
    and `GET /evals/dashboard` → 2xx).
  - `server/test/eval-runs.it.test.ts` (Docker-gated; `overrides.llm.openrouter` = canned fake; await completion by
    polling `GET /eval-runs/:id` until not `running`, 5 s cap): AC-15 (run, delete case, detail still lists it), AC-17
    (202 + snapshot fields), AC-21 (stored metrics), AC-22 (only a draft case → 409), AC-28 (insert `running` row,
    `reapInterrupted()` → `failed` / `interrupted`), AC-29 (draft case → `case` run with one case), AC-30 (suite then
    case run → summary uses the suite run; history lists both), AC-32 (three runs order + fields), AC-33 (detail
    shape), AC-34 (three suite runs on different days via direct `ran_at` updates, `days=30` → deltas + trend order),
    AC-35 (`days=5` → 422; none → 30), AC-37 (two agents, one without cases → one row with sparkline values, recent
    list), and the non-goal check (no new `agent_runs` / `reviews` / `findings` rows after a run).
- Skills: onion-architecture, fastify-best-practices
- Depends on: S6
- Check: `scripts/check.sh server typecheck deps test -- test/eval-` · `scripts/check.sh server it -- test/eval-cases.it.test.ts test/eval-runs.it.test.ts` (needs Docker; if the implementer has no Docker, report it and leave it to the main session)
  · the onion greps from the skill (`routes.ts` with `container.db`, `process.env` outside config, clock in `domain.ts`, `new AppError(…, 4xx)`): each prints nothing

### S8. Promote a compared agent version (agents module)
- Package / layer: server / agents module (domain, ports, service, repository, routes)
- ACs: server AC-39, AC-40, AC-41, AC-38 (404 for unknown version)
- Context: AC-39 `POST /agents/:id/versions/:v/promote` for an existing version ≠ current → write a **new** agent
  version whose config equals vN's snapshot (provider, model, system prompt, output schema, strategy, CI gate,
  repo-intel flag, skill links, and context documents where the snapshot has them) and return the updated `Agent`
  ("agent at v3, promote v1 → v4 with v1's prompt and links; `agent_versions` has v4"). AC-40 v is current → 409
  `version_already_active`. AC-41 runs and cases unchanged. Open question 5 default: skip skills / repos that no
  longer exist. History is append-only (never rewrite an old version). INSIGHTS 2026-11-28: link changes go through
  one transaction that bumps the version and snapshots; INSIGHTS 2026-12-06: a new required dep on
  `AgentsServiceDeps` breaks `test/agents-links.test.ts` and `test/agents-versions.it.test.ts` — add fakes there.
- Agent: implementer — Lane: server
- Files: `server/src/modules/agents/ports.ts`, `server/src/modules/agents/service.ts`,
  `server/src/modules/agents/repository.ts`, `server/src/modules/agents/routes.ts`,
  `server/src/modules/agents/domain.ts` (only if a pure helper is needed, e.g. `linksFromSnapshot(config)`),
  `server/test/agents-links.test.ts`, `server/test/agents-versions.it.test.ts`, `server/test/agents-promote.it.test.ts` (new)
- Do:
  - `AgentStore.promote(agentId: string, config: AgentVersionConfig, links: LinkSpec[], contextDocs: { repo_id:
    string; paths: string[] }[] | null): Promise<Agent | undefined>` — one transaction: update provider, model,
    system_prompt, output_schema, strategy, ci_fail_on, repo_intel and `version + 1`; replace `agent_skills` with
    `links`; when `contextDocs !== null` replace `agent_context_docs`; `snapshotVersion(tx, row)`.
  - New port `RepoIds = (workspaceId: string) => Promise<string[]>` (deps key `repoIds`), wired in `agents/routes.ts`
    as `async (ws) => (await app.container.repoStore.list(ws)).map((r) => r.id)`.
  - `AgentsService.promote(ws, agentId, version)`: agent (404) → `getVersion` (404) → `version === agent.version` →
    `ConflictError('version_already_active', …)` → links from `skill_links ?? skills.map(enabled: true)` filtered by
    `skills.existingIds` → context docs from `context_docs` filtered by `repoIds` (or `null` when the snapshot has
    none) → `agents.promote(...)`.
  - Route: `POST /agents/:id/versions/:version/promote`, params `VersionParams` (existing), response `Agent`, no body schema.
- Tests: with the step — `server/test/agents-promote.it.test.ts` (Docker-gated): AC-39 (agent at v3 → promote v1 →
  v4 with v1's prompt and links; `agent_versions` has v4), AC-40 (promote current → 409), AC-41 (an eval case and a
  run exist; counts and `GET /eval-runs/:id` equal before and after — insert the eval rows directly with the schema
  so this test does not depend on S7), 404 for an unknown version.
- Skills: onion-architecture, fastify-best-practices, drizzle-orm-patterns
- Depends on: S1, S2 (for the AC-41 rows); independent of S3–S7
- Check: `scripts/check.sh server typecheck deps test -- test/agents-links.test.ts` · `scripts/check.sh server it -- test/agents-promote.it.test.ts test/agents-versions.it.test.ts`

### S9. Seed ≥ 8 curated eval cases for the Security Reviewer
- Package / layer: server / db seed
- ACs: server AC-48
- Context: AC-48 `pnpm db:seed` creates ≥ 8 **active** cases for the seeded Security Reviewer (≥ 5 `must_find`, ≥ 3
  `must_not_flag`), each passing AC-10–AC-12; a second seed creates none. `db-is-a-leaf`: `src/db/*` (other than
  `seed.ts`, `seed-prompts.ts`, `migrate.ts`) must not import `modules/`; seed data is plain data. INSIGHTS
  2026-11-23: each seeded block needs its own idempotency check.
- Agent: implementer — Lane: server
- Files: `server/src/db/seed-evals.ts` (new), `server/src/db/seed.ts`, `server/test/eval-seed.it.test.ts` (new)
- Do:
  - `seed-evals.ts`: `export const SEED_EVAL_CASES: readonly SeedEvalCase[]` — 8 cases, each a small, real `git diff`
    text (headers + one hunk) and expectations on new-side lines: must_find — hard-coded live API key, SQL built by
    string concatenation, `child_process.exec` with request input, SSRF (`fetch(req.query.url)`), path traversal
    (`path.join(root, req.params.file)` without a check); must_not_flag — key read from `process.env`, parameterised
    query, `fetch` of a constant URL. PR meta title/body per case; neutral notes. Plus `export async function
    seedEvalCases(db: Db, workspaceId: string, agentId: string): Promise<number>` inserting each case only when no
    `eval_cases` row with that `(owner_id, name)` exists (version 1, status `active`, `owner_kind 'agent'`).
  - `seed.ts`: after agents are seeded, look up the Security Reviewer (as `seed.ts:310` does) and call `seedEvalCases`.
- Tests: with the step — `server/test/eval-seed.it.test.ts` (Docker-gated): seed twice; ≥ 8 active, ≥ 5 must_find,
  ≥ 3 must_not_flag, second seed adds 0; every seeded case passes `validateCase(…, parseUnifiedDiff)` from S3.
  Also run each seeded diff through `validateCase` in a unit case in `server/test/eval-draft-domain.test.ts` so the
  data is checked without Docker.
- Skills: drizzle-orm-patterns
- Depends on: S2, S3
- Check: `scripts/check.sh server typecheck deps test -- test/eval-draft-domain.test.ts` · `scripts/check.sh server it -- test/eval-seed.it.test.ts`

### S10. `eval:sensitivity` script and `verify:l06`
- Package / layer: server / composition root script + package scripts
- ACs: server AC-49, AC-50, AC-51, AC-52, AC-53, AC-54, AC-56
- Context:
  - AC-49 from `server/` with an OpenRouter key: three `sensitivity` runs on the seeded Security Reviewer's active
    cases through the eval runner, **real** OpenRouter calls: `baseline` (agent's current prompt), `changed` (fixed
    variant in the script), `bad` (fixed, deliberately bad prompt in the script), labelled
    `sensitivity:baseline|changed|bad`. Open question 4: provider always `openrouter`; model = agent model when on
    openrouter, else `deepseek/deepseek-v4-flash`; print the model.
  - AC-50 print one row per config: recall, precision, grounding pass rate, invalid citations, cost.
  - AC-51 exit 0 when ≥ 1 metric of `changed` differs from `baseline` and `bad` recall < `baseline` recall. AC-52
    otherwise exit 1 naming the failed check (`checkSensitivity` from S3).
  - AC-53 no key → exit 1 with exactly "No OpenRouter key — add one in Settings → API keys" **before any LLM call**;
    never print a key. AC-54 not run by `verify:l06`, `pnpm test` or CI. AC-56 `verify:l06` = `vitest run` over the
    scoring, frozen-snapshot, run-orchestration, sensitivity-check, contract-copy and eval integration tests; exit 0
    with no network / model call.
  - Runs of one agent cannot overlap (AC-24): the script awaits each run's `completion` before the next.
- Agent: implementer — Lane: server
- Files: `server/src/eval-sensitivity.ts` (new), `server/src/modules/eval/constants.ts` (prompt variants
  `SENSITIVITY_CHANGED_SUFFIX`, `SENSITIVITY_BAD_PROMPT`, `SENSITIVITY_FALLBACK_MODEL`), `server/package.json`
- Do:
  - `src/eval-sensitivity.ts` (composition root, like `server.ts`): `loadConfig()` → `buildApp({ config })` (no DB
    query in `buildApp`) → workspace from `app.container.auth.currentWorkspace(…)` (as the local provider allows) →
    find the agent named `Security Reviewer` via `agentsRepo.list` → `await app.container.llm('openrouter')` inside
    try/catch: `NotConfiguredError` → print the AC-53 line, `process.exitCode = 1`, close, return → for each of
    baseline / changed (`agent.system_prompt + SENSITIVITY_CHANGED_SUFFIX`) / bad: `startSensitivityRun`, `await
    completion`, `getRun` → print a fixed-width table (label, recall, precision, grounding, invalid, cost) → `const
    verdict = checkSensitivity(...)` → print `PASS` or `FAIL: <failures>` → exit code 0/1 → `app.close()`. A failed
    run prints its `error` and exits 1. Log no key, no prompt text of the bad prompt beyond its label.
  - `package.json` scripts: `"eval:sensitivity": "tsx src/eval-sensitivity.ts"`, `"verify:l06": "vitest run
    test/eval-domain.test.ts test/eval-draft-domain.test.ts test/eval-sensitivity-check.test.ts
    test/eval-service.test.ts test/eval-contract-copies.test.ts test/eval-cases.it.test.ts test/eval-runs.it.test.ts
    test/eval-seed.it.test.ts"`. No other script changes.
  - Confirm `.github/workflows/*` do not reference `eval:sensitivity` or `eval-sensitivity` (AC-54).
- Tests: the check logic is covered by T1 (`test/eval-sensitivity-check.test.ts`); the script itself is manual (AC-49–AC-53)
- Skills: onion-architecture, security
- Depends on: S6, S7, S9
- Check: `scripts/check.sh server typecheck deps` · `cd server && pnpm verify:l06` · `git grep -n "eval:sensitivity\|eval-sensitivity" .github server/test` (prints nothing)

### S11. Client data layer: api, hooks, query keys, messages, test providers
- Package / layer: client / lib
- ACs: client AC-3, AC-15–AC-17, AC-25–AC-29, AC-33, AC-34, AC-49, AC-55 (data side of each)
- Context: data flow `page → src/lib/hooks → src/lib/api.ts`; keys only in `query-keys.ts`; a mutation that shows its
  own error sets `meta: { errorUi: "inline" }` (client INSIGHTS 2026-11-28) — every run-starting mutation (AC-29),
  the draft mutation (AC-4/AC-5) and case save (AC-14). Polling every 2 s while `running`, one request in flight,
  stops on unmount (spec Non-functional). Strings in `messages/en/eval.json`; add `eval` to `MESSAGES` in
  `src/test/render.tsx` (INSIGHTS 2026-11-29). No `<…>` in ICU messages.
- Agent: implementer — Lane: client
- Files: `client/src/lib/api.ts`, `client/src/lib/hooks/evals.ts` (new), `client/src/lib/hooks/agents.ts`,
  `client/src/lib/hooks/query-keys.ts`, `client/src/lib/hooks/index.ts` (if it re-exports hooks),
  `client/messages/en/eval.json`, `client/src/test/render.tsx`
- Do:
  - `api.ts`: one method per server route of S7 + `promoteAgentVersion(agentId, version)`; typed with the S1 contracts.
  - `query-keys.ts`: `evalCases(agentId)`, `evalRuns(agentId)`, `evalRun(runId)`, `evalSummary(agentId, days)`,
    `evalDashboard()`.
  - `hooks/evals.ts`: `useEvalCases`, `useEvalRuns`, `useEvalRun(runId, { poll })` (`refetchInterval` 2000 while
    `status === 'running'`, else false), `useEvalRunsPolling(runIds)` (for run-all; `useQueries`), `useEvalSummary(agentId,
    days)`, `useEvalDashboard`, `useEvalCaseDraft` (mutation), `useCreateEvalCase`, `useUpdateEvalCase`,
    `useDeleteEvalCase`, `useStartSuiteRun`, `useStartCaseRun`, `useRunAllEvals` — invalidating the affected keys on
    success / run end. `hooks/agents.ts`: `usePromoteAgentVersion` (invalidates agent, versions and eval keys).
  - `eval.json`: add the keys every later client step uses (one block per surface: `findingAction`, `caseEditor.*`
    additions, `evalsTab.*` additions, `agentPage.*`, `runsTable.*`, `compare.*`, `dashboard.*` additions, `errors.*`,
    `alert.*` with `"{metric} dipped {points}pts on v{version}"`). Later steps may add keys; they must not rename these.
- Tests: none of its own (hooks are exercised through the component tests of S13–S18)
- Skills: frontend-architecture, react-best-practices
- Depends on: S1
- Check: `scripts/check.sh client typecheck lint deps`

### S12. Shared client libs: line diff (moved) and eval metric formatting
- Package / layer: client / lib
- ACs: client AC-22, AC-44, AC-45 (helpers), AC-21/AC-36 (delta text)
- Context: AC-22 a `null` metric or no suite run → "—" and no delta. AC-44 better (green) / worse (red), higher cost
  or more invalid citations is worse, and the words "better" / "worse" in text. AC-45 line diff of the two system
  prompts (reuse M2 `lineDiffToPatch`, moved for its second consumer — frontend-architecture: move function, test and
  every import; no re-export left behind).
- Agent: implementer — Lane: client
- Files: `client/src/lib/line-diff.ts` (new, moved from
  `src/app/skills/_components/SkillDetail/_components/VersionDiffModal/helpers.ts`), `client/src/lib/line-diff.test.ts`
  (moved cases), the VersionDiffModal `helpers.ts`, `helpers.test.ts` and `VersionDiffModal.tsx` imports,
  `client/src/lib/eval-metrics.ts` (new), `client/src/lib/eval-metrics.test.ts` (new)
- Do:
  - Move `LinePatch` + `lineDiffToPatch` to `src/lib/line-diff.ts`; VersionDiffModal imports `@/lib/line-diff`.
  - `eval-metrics.ts`: `formatRate(v: number | null): string` ("—" or `"87%"`), `formatDeltaPoints(d: number | null):
    { text: string; direction: 'up' | 'down' | 'flat' } | null` (fraction → points, one decimal trimmed: `↑ 4pt`),
    `deltaVerdict(metric: EvalCompareMetric, oldV, newV): 'better' | 'worse' | 'same' | null` with
    `LOWER_IS_BETTER = ['invalid_citations','cost_usd']` in the same file's constant section (pure lib file),
    `formatCost(v)`, `formatPass(passed, scored)`.
- Tests: with the step — `client/src/lib/line-diff.test.ts`, `client/src/lib/eval-metrics.test.ts` (null → "—", direction table for AC-44)
- Skills: frontend-architecture
- Depends on: S1
- Check: `scripts/check.sh client typecheck deps test -- line-diff eval-metrics VersionDiffModal`

### S13. Case editor (`src/components/eval-case-editor/`)
- Package / layer: client / shared component
- ACs: client AC-6–AC-19, AC-3 (opens prefilled, saves nothing)
- Context:
  - AC-6 name, kind control (MUST FIND / MUST NOT FLAG **badge** for a case from a finding, **selector** for a manual
    case), tabs Diff / Files / PR meta, notes, expected output as editable JSON. AC-7 Diff tab = editable monospace
    textarea; Save body carries the new diff. AC-8 Files tab lists each file of the current diff text with added /
    removed counts, updated live. AC-9 PR meta tab edits title and body.
  - AC-10 `must_not_flag` + `draft` → notice "Draft — not used in runs until confirmed" and a "Save draft" button.
  - AC-11 valid JSON matching `EvalExpectations` → "valid JSON"; else "Invalid JSON" or the schema error, Save disabled.
  - AC-12 "Finding skeleton" appends `{ file: first file, start_line: first new-side line of its first hunk, severity:
    'WARNING', category: '', title: '' }`. AC-13 no file with a hunk → button disabled.
  - AC-14 422 (`invalid_diff`, `case_diff_too_large`, `expectation_not_in_diff`, `validation_error`) → stays open,
    server message next to the field it names (diff codes → Diff tab; `expectation_not_in_diff` / `validation_error`
    → expected output).
  - AC-15 Save ok + Run on save off → close, toast "Eval case saved", case list refetched. AC-16 Run on save on → stay
    open, start a case run, show progress + result in the last-run block. AC-17 "Run case" on a saved, unchanged case
    → "Running…" then result. AC-18 unsaved / dirty → "Run case" disabled with "Save first". AC-19 last result block:
    passed / failed / error / never run, expected N, got M, duration, cost.
  - Untrusted: diff, title, body shown only in textareas / `<pre>` — never Markdown / HTML.
  - Rendered in a `Drawer` (or wide `Modal`) from `@devdigest/ui`; consumers: PR page (S14) and Evals tab (S16).
- Agent: implementer — Lane: client
- Files: `client/src/components/eval-case-editor/EvalCaseEditor.tsx`, `constants.ts`, `helpers.ts`,
  `helpers.test.ts`, `styles.ts`, `useCaseEditorState.ts` (form state + dirty flag), `index.ts`,
  `EvalCaseEditor.test.tsx` (all new)
- Do: props `{ agentId: string; initial: EvalCaseDraft | EvalCase | null /* null = new manual case */; onClose: () =>
  void }`. Helpers: `diffFiles(text): { path; additions; deletions; hasHunk }[]` (line split, no regex over the whole
  text), `findingSkeleton(text): EvalExpectation | null`, `parseExpectationsJson(text): { ok: true; value } | { ok:
  false; kind: 'json' | 'schema'; message }` (uses `EvalExpectations.safeParse` from `@devdigest/shared`),
  `fieldForErrorCode(code)`, `isDirty(initial, current)`. Save → create (draft / new) or PATCH (existing).
- Tests: with the step — `helpers.test.ts` (AC-8, AC-12, AC-11 parsing, error-code → field), `EvalCaseEditor.test.tsx`
  (AC-6 both modes, AC-7, AC-9, AC-10, AC-11, AC-13, AC-14, AC-15, AC-16, AC-17 with fake timers, AC-18, AC-19), via
  `renderWithProviders` + `mockApi`.
- Skills: frontend-architecture, react-best-practices, react-testing-library
- Depends on: S11
- Check: `scripts/check.sh client typecheck lint deps test -- EvalCaseEditor eval-case-editor`

### S14. FindingCard "Turn into eval case"
- Package / layer: client / PR page component
- ACs: client AC-1, AC-2, AC-3, AC-4, AC-5
- Context: AC-1 accepted or dismissed → enabled "Turn into eval case" in the actions row. AC-2 untriaged → disabled
  with hint "Accept or dismiss first". AC-3 click → request the draft, open the case editor prefilled, save nothing.
  AC-4 409 `eval_case_exists` → "Already an eval case" with a link to `/agents/<owner_id>?tab=evals` (owner id from
  `error.details.owner_id`, Open question 2). AC-5 other error → server message inline, button stays enabled. No
  toast for these (mutation `meta: { errorUi: "inline" }`). e2e flows 04 and 05 assert FindingCard text — add, do not
  change, visible text.
- Agent: implementer — Lane: client
- Files: `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingCard/FindingCard.tsx`, its `constants.ts`,
  `helpers.ts`, `styles.ts`, `FindingCard.test.tsx`
- Do: `canTurnIntoCase(f)` in `helpers.ts`; the button, the draft mutation and the `EvalCaseEditor` (from
  `@/components/eval-case-editor`, `agentId = draft.owner_id`) live in FindingCard; the editor opens only when the
  draft arrives. Existing inline offenders in the file stay where they are (frontend-architecture "When the file
  breaks these rules").
- Tests: with the step — `FindingCard.test.tsx`: AC-1, AC-2, AC-3 (`mockApi` draft route; editor shows name, diff,
  expectation; no POST to eval-cases), AC-4 (link href), AC-5 (409 `diff_unavailable` → message, button enabled).
- Skills: frontend-architecture, react-best-practices, react-testing-library
- Depends on: S13
- Check: `scripts/check.sh client typecheck lint deps test -- FindingCard`

### S15. Runs table and compare modal (`src/components/eval-runs/`)
- Package / layer: client / shared component
- ACs: client AC-41–AC-50
- Context: AC-41 runs newest first; checkbox labelled by version and date; started time, status, scope tag for
  `case` / `sensitivity`, model, `v7`, dataset version, recall, precision, grounding, invalid citations, pass `x/y`,
  cost. AC-42 Compare enabled only with exactly two `done` runs checked. AC-43 modal shows the older run first and
  `old → new` + delta for recall, precision, grounding, invalid citations, cost. AC-44 better / worse colour **and**
  text (S12 `deltaVerdict`). AC-45 each run's model, agent version, dataset version, and a line diff of the two system
  prompts (S12 `lineDiffToPatch` + `DiffViewer` from `@/components/diff-viewer`). AC-46 different dataset versions →
  "Different case sets — metrics are not directly comparable". AC-47 cases whose result flipped (pass ↔ fail).
  AC-48 "Promote v<N>" only when the newer run's agent version ≠ the agent's current version **and** it is not a
  sensitivity run. AC-49 Promote → confirm dialog → one POST `/agents/:id/versions/<N>/promote` → toast "v<N> is now
  active (saved as v<M>)" → refresh agent + eval queries. AC-50 focus trapped; Escape and Close close it and return
  focus to Compare (`Button` does not forward refs — wrap it, client INSIGHTS 2026-12-06). Prompts are plain text.
- Agent: implementer — Lane: client
- Files: `client/src/components/eval-runs/RunsTable.tsx`, `CompareModal.tsx`, `constants.ts`, `helpers.ts`,
  `helpers.test.ts`, `styles.ts`, `index.ts`, `RunsTable.test.tsx`, `CompareModal.test.tsx` (all new)
- Do: `RunsTable` props `{ agentId: string; currentVersion: number; runs: EvalRunSummary[] }`; `CompareModal` loads
  both details with `useEvalRun` and uses `usePromoteAgentVersion` + `ConfirmDialog`. Helpers: `canCompare(selected,
  runs)`, `orderOldNew(a, b)`, `flippedCases(oldDetail, newDetail)`, `canPromote(newer, currentVersion)`,
  `scopeTagKey(scope)`.
- Tests: with the step — `helpers.test.ts` (AC-42 counts, AC-47 flips, AC-48 rule), `RunsTable.test.tsx` (AC-41,
  AC-42), `CompareModal.test.tsx` (AC-43, AC-44 text, AC-45 one added / one removed line, AC-46, AC-47, AC-48 three
  renders, AC-49 one POST + toast, AC-50 Escape + focus).
- Skills: frontend-architecture, react-best-practices, react-testing-library
- Depends on: S11, S12
- Check: `scripts/check.sh client typecheck lint deps test -- RunsTable CompareModal eval-runs`

### S16. Agent editor Evals tab
- Package / layer: client / agents route
- ACs: client AC-20–AC-30
- Context: AC-20 tab `evals` after Context, reachable as `?tab=evals`. AC-21 cards recall, precision, grounding pass
  rate, invalid citations, cases passed (`17/20`) from the latest done suite run, each with its change vs the previous
  (`↑ 4pt`), and "View full dashboard" → `/evals/<agentId>` (data from `useEvalSummary(agentId, 30)`). AC-22 null →
  "—", no delta. AC-23 case rows: name (ellipsis, full name in `title`), kind badge, Draft badge, "expected N
  finding(s), got M" or "never run", first expectation `SEVERITY · category` or "assert not flagged" for must_not_flag;
  run / edit / delete buttons whose accessible names include the case name. AC-24 "New eval case" → empty editor,
  kind selector at MUST FIND. AC-25 Confirm a draft → PATCH `status: active`, badge gone after refetch. AC-26 delete
  asks in a dialog, then one DELETE. AC-27 "Run all evals" → suite run, button disabled "Running…", poll every 2 s until
  `done` / `failed`, then re-enabled and queries refreshed. AC-28 no active case → disabled with "Add or confirm an
  eval case first". AC-29 run-start 409 → server message inline once, no toast. AC-30 runs table (S15) in the tab.
  e2e flow 03 covers the agent editor; adding a tab must not rename the existing ones.
- Agent: implementer — Lane: client
- Files: `client/src/app/agents/[id]/constants.ts` (add `{ key: "evals", labelKey: "editor.tabs.evals", icon: … }`),
  `client/src/app/agents/[id]/helpers.test.ts` (AC-20 `parseAgentTab("evals")`), `client/messages/en/agents.json`
  (`editor.tabs.evals`), `client/src/app/agents/[id]/_components/AgentEditor/AgentEditor.tsx` (render the tab),
  `client/src/app/agents/[id]/_components/AgentEditor/_components/EvalsTab/` (new: `EvalsTab.tsx`, `constants.ts`,
  `helpers.ts`, `helpers.test.ts`, `styles.ts`, `index.ts`, `EvalsTab.test.tsx`)
- Do: helpers `caseResultLine(c)` → message key + values, `expectationLabel(c)`, `hasActiveCase(cases)`. Use
  `MetricCard` from `@devdigest/ui`, S12 formatters, `EvalCaseEditor`, `RunsTable`, `ConfirmDialog`.
- Tests: with the step — `helpers.test.ts` (both files), `EvalsTab.test.tsx` (AC-21 values + delta + link, AC-23
  texts and `aria-label`s, AC-24, AC-25, AC-26, AC-27 fake timers, AC-28, AC-29 one message no toast, AC-30),
  `AgentEditor.test.tsx` gets one case for the tab button (AC-20).
- Skills: frontend-architecture, react-best-practices, react-testing-library
- Depends on: S13, S15
- Check: `scripts/check.sh client typecheck lint deps test -- EvalsTab AgentEditor agents`

### S17. Per-agent eval page `/evals/[agentId]`
- Package / layer: client / new route
- ACs: client AC-31–AC-40
- Context: AC-31 "All agents" → `/evals`, agent name, model badge, "Regression harness · N runs on the M-case set".
  AC-32 agent select → `router.push('/evals/<id>')`. AC-33 range select 7 / 30 / 90 reloads the summary with that
  `days` and keeps it in `?days=`, default 30 (assert the query string from `vi.mocked(fetch).mock.calls`, client
  INSIGHTS 2026-12-06). AC-34 "Run eval" = AC-27 behaviour. AC-35 alert banner with the alert text (message
  `alert.dipped`), none when `null`. AC-36 cards recall / precision / grounding with value, delta, sparkline of the
  range's trend points. AC-37 `LineChart` with three lines + a text summary of first and last values for screen
  readers. AC-38 < 2 suite runs in range → "Run the eval twice to see a trend". AC-39 loading skeleton / error with
  Retry / "No eval cases yet" with a link to `/agents/<id>?tab=evals`. AC-40 runs table (S15).
- Agent: implementer — Lane: client
- Files: `client/src/app/evals/[agentId]/page.tsx` (new, thin), `client/src/app/evals/[agentId]/_components/AgentEvalView/`
  (new: `AgentEvalView.tsx`, `constants.ts` (`RANGE_OPTIONS = [7, 30, 90]`, `DEFAULT_DAYS = 30`), `helpers.ts`,
  `helpers.test.ts`, `styles.ts`, `index.ts`, `AgentEvalView.test.tsx`)
- Do: helpers `parseDays(raw)`, `trendSeries(trend)`, `trendSummary(trend)` (key + values), `alertText` values.
  Agent list for the select from the existing `useAgents` hook.
- Tests: with the step — `helpers.test.ts`, `AgentEvalView.test.tsx` (AC-31 … AC-40, each named).
- Skills: frontend-architecture, next-best-practices, react-best-practices, react-testing-library
- Depends on: S15, S12
- Check: `scripts/check.sh client typecheck lint deps test -- AgentEvalView`

### S18. Eval Dashboard `/evals` and the sidebar entry
- Package / layer: client / new route + vendored nav
- ACs: client AC-51–AC-56
- Context: AC-51 sidebar "Eval Dashboard" under Skills Lab → `/evals`, `aria-current` on `/evals`. AC-52 one row per
  agent with cases: name, model badge, last run (`vN · date · x/y pass`, status) or "never run", recall sparkline,
  recall / precision / grounding. AC-53 a row links to `/evals/<agentId>`. AC-54 20 newest runs: agent, date, `vN`,
  status badge (running / done / failed), three metrics, pass `x/y`. AC-55 "Run all agents" → start, button
  "Running…", poll until every started run ends, list each skipped agent with its reason. AC-56 skeleton / error with
  Retry / "No eval cases yet — turn a finding into one". `src/vendor/ui/nav.ts` is vendored: add one item only
  (`{ key: "evals", label: "Eval Dashboard", icon: …, href: "/evals" }` after Agents). e2e flow 01 checks the shell.
- Agent: implementer — Lane: client
- Files: `client/src/vendor/ui/nav.ts`, `client/src/components/app-shell/Sidebar.test.tsx`, `client/src/app/evals/page.tsx`
  (new, thin), `client/src/app/evals/_components/EvalDashboard/` (new: `EvalDashboard.tsx`, `constants.ts`,
  `helpers.ts`, `helpers.test.ts`, `styles.ts`, `index.ts`, `EvalDashboard.test.tsx`)
- Do: helpers `lastRunLine(row)` (key + values), `skipReasonKey(reason)`, `allRunsEnded(runs)`. Uses
  `useEvalDashboard`, `useRunAllEvals`, `useEvalRunsPolling`, `Sparkline`, `Badge`.
- Tests: with the step — `Sidebar.test.tsx` (AC-51 link + `aria-current`), `helpers.test.ts`, `EvalDashboard.test.tsx`
  (AC-52 … AC-56).
- Skills: frontend-architecture, next-best-practices, react-best-practices, react-testing-library
- Depends on: S11, S12
- Check: `scripts/check.sh client typecheck lint deps test -- EvalDashboard Sidebar`

## Traceability

Rows start from each spec's Traceability table (Source column); the plan adds steps and tests.

| AC | Source (from spec) | Step(s) | Test (file › name) | Verify (from spec) |
|---|---|---|---|---|
| server AC-1, AC-2 | homework step 2; mockup 1; `findings` schema | S3, S4, S5, S7 | `test/eval-cases.it.test.ts › AC-1 …`, `› AC-2 …`; `test/eval-draft-domain.test.ts › draftFromFinding` | it |
| server AC-3, AC-4, AC-6 | homework step 2 | S5, S7 | `test/eval-cases.it.test.ts › AC-3 / AC-4 / AC-6`; `test/eval-service.test.ts › AC-6 details` | it |
| server AC-5 | homework step 2 | S5 | `test/eval-service.test.ts › AC-5 diff_unavailable` | unit |
| server AC-7 | "draft the user confirms" | S4, S5, S7 | `test/eval-cases.it.test.ts › AC-7` | it |
| server AC-8 | "draft the user confirms" | S3, S5 | `test/eval-service.test.ts › AC-8`; `test/eval-draft-domain.test.ts › caseStatusOnCreate` | unit |
| server AC-9 | user change (manual case) | S5, S7 | `test/eval-cases.it.test.ts › AC-9` | it |
| server AC-10, AC-11, AC-12 | mockup 6; `reviewer-core/src/grounding.ts` | T1, S3 | `test/eval-domain.test.ts › AC-10 / AC-11 / AC-12` | unit |
| server AC-13 | mockup 6 | S1, S7 | `test/eval-cases.it.test.ts › AC-13`; `test/eval-contract-copies.test.ts › expectation parse` | it |
| server AC-14 | user change (editable diff) | S5, S7 | `test/eval-cases.it.test.ts › AC-14` | it |
| server AC-15, AC-16 | mockup 5, 6 | S2, S4, S6, S7 | `test/eval-runs.it.test.ts › AC-15`; `test/eval-cases.it.test.ts › AC-16` | it |
| server AC-17 | homework step 3 | S4, S6, S7 | `test/eval-runs.it.test.ts › AC-17` | it |
| server AC-18 | homework step 3 | T1, S3 | `test/eval-domain.test.ts › AC-18` | unit |
| server AC-19 | verify:l06 "frozen snapshot" | S6 | `test/eval-service.test.ts › AC-19` | unit |
| server AC-20 | interview decision | S6 | `test/eval-service.test.ts › AC-20` | unit |
| server AC-21 | homework metrics | S6, S7 | `test/eval-runs.it.test.ts › AC-21` | it |
| server AC-22 | edge cases | S6, S7 | `test/eval-runs.it.test.ts › AC-22` | it |
| server AC-23, AC-24, AC-25, AC-26, AC-27 | edge cases; INSIGHTS 2026-11-29 | S2, S6 | `test/eval-service.test.ts › AC-23 / AC-24 / AC-25 / AC-26 / AC-27` | unit |
| server AC-28 | edge cases | S4, S6, S7 | `test/eval-runs.it.test.ts › AC-28` (Open question 1) | it |
| server AC-29, AC-30 | mockup 6; user change | S6, S7 | `test/eval-runs.it.test.ts › AC-29 / AC-30` | it |
| server AC-31 | mockup 2; user change | S6 | `test/eval-service.test.ts › AC-31` | unit |
| server AC-32, AC-33 | homework "run history"; mockup 4 | S4, S6, S7 | `test/eval-runs.it.test.ts › AC-32 / AC-33` | it |
| server AC-34, AC-35 | mockup 3 | S6, S7 | `test/eval-runs.it.test.ts › AC-34 / AC-35` | it |
| server AC-36 | mockup 3 | T1, S3 | `test/eval-domain.test.ts › AC-36` | unit |
| server AC-37 | mockup 2; step 6 | S6, S7 | `test/eval-runs.it.test.ts › AC-37` | it |
| server AC-38 | workspace scoping | S4, S5, S7, S8 | `test/eval-cases.it.test.ts › AC-38`; `test/agents-promote.it.test.ts › unknown version 404` | it |
| server AC-39, AC-40, AC-41 | mockup 4 Promote | S8 | `test/agents-promote.it.test.ts › AC-39 / AC-40 / AC-41` | it |
| server AC-42 … AC-46 | homework step 4 | T1, S3 | `test/eval-domain.test.ts › AC-42 … AC-46` | unit |
| server AC-47 | verify:l06 scoring | S6 | `test/eval-service.test.ts › AC-47` | unit |
| server AC-48 | "≥ 8 curated cases" | S9 | `test/eval-seed.it.test.ts › AC-48`; `test/eval-draft-domain.test.ts › seeded cases validate` | it |
| server AC-49, AC-50, AC-51, AC-53 | homework step 7 | S6, S10 | manual — `cd server && pnpm eval:sensitivity` (main session, real key) | manual |
| server AC-52 | homework step 7 | T1, S3, S10 | `test/eval-sensitivity-check.test.ts › AC-52` | manual / unit |
| server AC-54 | homework step 7 | S10 | `git grep` check in S10 | manual |
| server AC-55 | INSIGHTS 2026-11-21 | S1 | `test/eval-contract-copies.test.ts › AC-55` | unit |
| server AC-56 | verify:l06 | S10 | manual — `pnpm verify:l06` with no key / network | manual |
| server AC-57 | verify:l06 | S7 | `test/eval-cases.it.test.ts › AC-57` | it |
| client AC-1 … AC-5 | mockup 1; homework step 2 | S11, S13, S14 | `FindingCard.test.tsx › AC-1 … AC-5` | component |
| client AC-6, AC-7, AC-9, AC-10, AC-11, AC-13 … AC-19 | mockup 6; user change | S13 | `EvalCaseEditor.test.tsx › AC-n` | component |
| client AC-8, AC-12 | mockup 6 | S13 | `eval-case-editor/helpers.test.ts › diffFiles / findingSkeleton`; `EvalCaseEditor.test.tsx › AC-8 / AC-12` | unit / component |
| client AC-20 | mockup 5 | S16 | `app/agents/[id]/helpers.test.ts › AC-20`; `AgentEditor.test.tsx › AC-20` | unit / component |
| client AC-21, AC-23 … AC-30 | mockup 5; step 5 | S11, S16 | `EvalsTab.test.tsx › AC-n` | component |
| client AC-22 | mockup 5 | S12 | `src/lib/eval-metrics.test.ts › AC-22` | unit |
| client AC-31 … AC-40 | mockup 3; user change | S17 | `AgentEvalView.test.tsx › AC-n` | component |
| client AC-41, AC-42 | mockups 3, 4 | S15 | `RunsTable.test.tsx › AC-41 / AC-42`; `eval-runs/helpers.test.ts › canCompare` | component |
| client AC-43, AC-45 … AC-50 | mockup 4 | S12, S15 | `CompareModal.test.tsx › AC-n`; `eval-runs/helpers.test.ts › flippedCases / canPromote` | component |
| client AC-44 | mockup 4 | S12, S15 | `src/lib/eval-metrics.test.ts › AC-44`; `CompareModal.test.tsx › AC-44` | unit / component |
| client AC-51 | mockup 2 | S18 | `Sidebar.test.tsx › AC-51` | component |
| client AC-52 … AC-56 | mockup 2; step 6 | S18 | `EvalDashboard.test.tsx › AC-n` | component |

## Contracts and data

- Zod contracts (both copies, S1): new `contracts/eval.ts` — `EvalCaseKind`, `EvalCaseStatus`, `EvalRunScope`,
  `EvalRunStatus`, `EvalCaseResultStatus`, `EvalExpectation`, `EvalExpectations`, `EvalCaseMeta`, `EvalCaseInput`,
  `EvalCasePatch`, `EvalCaseDraft`, `EvalCaseLastResult`, `EvalCase`, `EvalMetrics`, `EvalSnapshotSkill`,
  `EvalConfigSnapshot`, `EvalRunSummary`, `EvalDroppedFinding`, `EvalCaseResult`, `EvalRunDetail`, `EvalSkipReason`,
  `EvalRunAllResult`, `EvalTrendPoint`, `EvalMetricDeltas`, `EvalAlertMetric`, `EvalAlert`, `EvalDays`,
  `EvalSummaryQuery`, `EvalAgentSummary`, `EvalDashboardRow`, `EvalDashboard` (fields in S1). Removed: old
  `EvalCaseInput`, `EvalRunRecord`, `EvalRunResult`, `EvalTrendPoint`, `EvalDashboard` (`eval-ci.ts`), `EvalCase`
  (`knowledge.ts`). Kept: `EvalRun`, `EvalPerTrace`, `EvalOwnerKind`.
- Errors (stable codes): 409 `finding_not_triaged`, `finding_has_no_agent`, `diff_unavailable`, `eval_case_exists`
  (`details: { case_id, owner_id }`), `no_eval_cases`, `too_many_eval_cases`, `eval_run_in_progress`,
  `not_configured`, `version_already_active`; 422 `invalid_diff`, `case_diff_too_large`, `expectation_not_in_diff`
  (`details: { index }`), `validation_error`; 404 `not_found`.
- Migration: yes — two, generated by `pnpm db:generate --name …` (S2):
  - `0021_eval_pipeline_add` — `eval_cases` + kind, status, version, source_finding_id, created_at, updated_at, two
    indexes; `eval_runs` + run-record columns, `case_id DROP NOT NULL`, three indexes incl. the partial unique
    `running` index; new `eval_run_results`.
  - `0022_eval_pipeline_drop` — drops `eval_runs.case_id`, `actual_output`, `pass`, `citation_accuracy`.
  - Why two: drizzle-kit asks an interactive rename question when one generate both drops and adds columns
    (`server/INSIGHTS.md` 2026-11-28).

## Tests

- `server/test/eval-domain.test.ts` (T1) — happy: overlap, scoring, metrics, dataset version, alert; edge: zero
  denominators, adjacent lines, other file, 0.5-pt drop, 100,001 chars; mocks: none — server AC-10, 11, 12, 18, 36, 42–46.
- `server/test/eval-sensitivity-check.test.ts` (T1) — happy: changed differs + bad worse → ok; edge: each failure,
  null recall — server AC-52.
- `server/test/eval-draft-domain.test.ts` (S3, S9) — `patchToUnifiedDiff`, `draftFromFinding`, `caseStatusOnCreate`,
  seeded cases validate — server AC-1, AC-2, AC-8, AC-48 (data).
- `server/test/eval-contract-copies.test.ts` (S1) — byte-identical trees; expectation parse edges — server AC-55, AC-13.
- `server/test/eval-service.test.ts` (S5, S6) — fakes from `test/helpers/eval-fakes.ts` (in-memory stores, scripted /
  recording / counting / throwing fake `LLMProvider`) — server AC-5, 6, 8, 19, 20, 23–27, 31, 47.
- `server/test/eval-cases.it.test.ts`, `server/test/eval-runs.it.test.ts` (S7) — testcontainers, `describe.skip`
  without Docker; fake LLM through `overrides.llm.openrouter` — server AC-1–4, 6, 7, 9, 13–17, 21, 22, 28–30,
  32–35, 37, 38, 57, and "no `agent_runs` / `reviews` / `findings` rows".
- `server/test/agents-promote.it.test.ts` (S8) — server AC-39, 40, 41; `agents-links.test.ts` /
  `agents-versions.it.test.ts` only gain the `repoIds` fake.
- `server/test/eval-seed.it.test.ts` (S9) — server AC-48.
- Client (S12–S18) — `renderWithProviders` + `mockApi`, `fireEvent`, fake timers for polling; helpers tested in
  `helpers.test.ts` / `src/lib/*.test.ts`: `line-diff`, `eval-metrics`, `eval-case-editor`, `FindingCard`,
  `eval-runs` (RunsTable, CompareModal), `EvalsTab`, `AgentEditor`, `app/agents/[id]/helpers`, `AgentEvalView`,
  `EvalDashboard`, `Sidebar` — client AC-1…AC-56.
- `verify:l06` (S10) = `vitest run test/eval-domain.test.ts test/eval-draft-domain.test.ts
  test/eval-sensitivity-check.test.ts test/eval-service.test.ts test/eval-contract-copies.test.ts
  test/eval-cases.it.test.ts test/eval-runs.it.test.ts test/eval-seed.it.test.ts`.

## Execution

Run with `/run-plan docs/plans/m6-eval-pipeline.md`.

- multi-agent:
  1. **S1** (contracts, implementer) — alone, first.
  2. Then in parallel:
     - **server lane**: **T1** (test-writer, tdd) ‖ **S2** → **S3** → **S4** → **S5** → **S6** → **S7** → **S9** → **S10**;
       **S8** (Promote) needs only S1 + S2 and can run anywhere in the lane (suggested: right after S2, while T1 is
       still being written, to de-risk the agents-module change early).
     - **client lane**: **S11** → **S12** → **S13** → **S14** → **S15** → **S16** → **S17** → **S18**
       (S12 needs only S1; S17 and S18 depend on S15 / S11–S12 only, so S17 ‖ S18 is safe if run-plan splits the lane).
  3. **plan-verifier** (runs the whole-change verification once) → gaps back to the lane's implementer.
  4. **architecture-reviewer** ‖ **security-reviewer**.
  5. **doc-writer**.
  6. Main session: `scripts/check.sh server it` (Docker), `cd client && pnpm build` (dev server down),
     `./scripts/e2e.sh`, then `pnpm eval:sensitivity` with the user's key (real model, manual AC-49–AC-53).
- Time-boxing for tonight: if time runs short, the server lane is the priority (S1–S10, which carry `verify:l06` and
  `eval:sensitivity`); client S17 / S18 are the last steps and can land after the deadline without blocking the
  server deliverables.

## Verification (whole change)

Run once by the plan-verifier, not by the implementer.

- contracts: `scripts/check.sh contracts`
- server: `scripts/check.sh server` · `cd server && pnpm verify:l06` · `scripts/check.sh server it -- test/eval- test/agents-` (Docker — main session if the verifier has none)
- reviewer-core: `scripts/check.sh reviewer-core typecheck` (the shared-contract change can break it)
- client: `scripts/check.sh client` · `cd client && pnpm build` (main session; not while `pnpm dev` is up)
- onion greps from `onion-architecture` (from `server/`): each prints nothing
- frontend-architecture greps 1–6 (from `client/`): no new lines
- e2e flows that may break: `01-app-boot` (sidebar entry), `03-agents` (new tab), `04-pr-findings` and `05-pr-diff`
  (new FindingCard button) — `./scripts/e2e.sh` (main session)
- manual: `cd server && pnpm eval:sensitivity` (real OpenRouter key; AC-49–AC-53) and once with no key (AC-53);
  `pnpm verify:l06` with the network off (AC-56)

## Risks and open questions

- Open questions 1–5 are at the top; the plan assumes their defaults.
- Real-model noise (server AC-52): one sample per case, so `eval:sensitivity` can fail on an unchanged config. The
  `bad` prompt must be clearly destructive (e.g. "Reply with no findings unless a line literally contains the word
  TODO") so its recall falls; `changed` must change behaviour (e.g. "Also flag every use of `any`") so a metric moves.
- Grounding drops canned fake findings whose lines fall outside the case diff — fixtures must cite real new-side lines.
- `eval_runs` new `NOT NULL` columns assume an empty table; check `SELECT count(*) FROM eval_runs` before migrating a
  long-lived dev DB (main session).
- The partial unique index turns a concurrent second start into a `23505`; the repository must map only that index
  name, not every unique violation.
- Background runs live in the API process; a restart marks them `failed` / `interrupted` (AC-28) — expected.
- Moving `lineDiffToPatch` touches the Skills VersionDiffModal; its tests must keep passing (S12 check filters it).
- Client `FindingCard` gains a hook (mutation) and a drawer; FindingsPanel / DiffFindingCard tests that render it
  need the `eval` namespace (S11 adds it to `MESSAGES`).
- `pnpm typecheck` in client can fail transiently while `next dev` regenerates `.next` (client INSIGHTS 2026-11-29); rerun before changing code.

## Out of scope

- Spec changes — a different answer to Q2, Q3 or Q5 goes back to the `spec-creator`.
- Skill evals (`owner_kind = 'skill'`), pre-push gate hook, cost cap, LLM-as-judge, repeated samples, evals in CI or on a schedule.
- Cleaning up cases of a deleted agent (they stay unreachable).
- Any change to the grounding gate, score recomputation or the PR review run path.
- A new e2e flow (the client spec requires none).
- Architecture and security review (separate agents), docs (`doc-writer`), INSIGHTS entries (`engineering-insights`, end of run).
