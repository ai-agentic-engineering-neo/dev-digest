# Implementation Plan: Eval Pipeline

## Requirements source
- Spec: `specs/2026-12-09-eval-pipeline.md` (Status: approved 2026-12-09); design transcription `specs/2026-12-09-eval-pipeline.design.md` (D1–D6; D7 out of scope).
- Review answers (user): "multi, all defaults, R1–R4 yes" → Q1 (a), Q2 (a), Q3 (a), Q4 yes, R1–R4 accepted.
- Homework context (prompt): model-free `pnpm verify:l06` in `server/package.json`; manual sensitivity test (baseline → changed prompt → bad prompt) with results in the PR.
- Where the design and an AC disagree, the AC wins (e.g. "Grounding pass rate" not "Citation accuracy"; "cases passed" not "Traces passed").

## Requirements
REQ-01..REQ-69 = spec AC-01..AC-69, one to one. Wording is quoted from the spec (elided with "…"); the full text in the spec is binding.

| REQ | Quoted statement | Origin | Check |
|---|---|---|---|
| REQ-01 | "КОЛИ the user clicks "Turn into eval case" on an accepted finding … open a review modal pre-filled with … a suggested unique name; one expectation of kind `must_find` … the frozen input diff; the PR title and description … Nothing is persisted until the user saves." | AC-01 | eval.it (preview writes nothing); EvalCaseEditorModal test |
| REQ-02 | "… on a dismissed finding … pre-filled with one expectation of kind `must_not_flag` and a visible "Draft — confirm before it is used in runs" notice." | AC-02 | eval.it; modal test |
| REQ-03 | "… saves a case reviewed from an accepted finding … status `confirmed`, a link to the source finding, and the review's agent as its owner." | AC-03 | eval.it |
| REQ-04 | "… from a dismissed finding … status `draft`, a link to the source finding, and the review's agent as its owner." | AC-04 | eval.it |
| REQ-05 | "… clicks "Confirm" on a draft case … set its status to `confirmed`." | AC-05 | eval.it; EvalsTab test |
| REQ-06 | "ЯКЩО the finding is neither accepted nor dismissed … disable … tooltip "Accept or dismiss the finding first"; reject the server request with 422." | AC-06 | eval.it; EvalCaseAction test |
| REQ-07 | "ЯКЩО the finding's review has no agent or its agent no longer exists … disable the button; reject … 422 `finding_has_no_agent`." | AC-07 | eval.it; EvalCaseAction test |
| REQ-08 | "ЯКЩО an eval case already exists for the finding … 409 and the existing case id; show "Eval case exists" … linking to that case" | AC-08 | eval.it; EvalCaseAction test |
| REQ-09 | "ЯКЩО the finding id does not exist or belongs to another workspace … 404." | AC-09 | eval.it |
| REQ-10 | "ЯКЩО the stored diff has no patch for the finding's file … 422 `finding_file_has_no_patch`." | AC-10 | eval.it |
| REQ-11 | "ЯКЩО the frozen input diff exceeds 1,500 changed lines … flag the preview as too large; reject saving with 422 `case_diff_too_large`; offer a "Trim to this file" action" | AC-11 | helpers unit; eval.it; modal test |
| REQ-12 | "… copy the diff and PR meta into the case. Later PR re-syncs, review deletions or PR deletions (shall) leave the case input unchanged. When the source finding is deleted, only the source link is cleared." | AC-12 | eval.it |
| REQ-13 | "КОЛИ the user opens a case … name and status; the input diff (tab Diff), the changed file list (tab Files) and the PR meta (tab PR meta); its expectations as editable JSON; the result of that case in the latest finished run, or "never run"." | AC-13 | modal test; eval.it (`last_result`) |
| REQ-14 | "КОЛИ the user clicks "+ New eval case" … name, paste a unified diff, … PR title and description, … list of expectations or "expect no findings". On save … `confirmed` for the current agent." | AC-14 | modal test; eval.it |
| REQ-15 | "… each expectation as `{kind: must_find \| must_not_flag, file, start_line, end_line}` plus optional … `severity`, `category` and `title`. "Expect no findings" … a `must_not_flag` expectation that covers the whole case diff." | AC-15 | contract test; scoring unit |
| REQ-16 | "ЯКЩО the expected-output JSON … is not valid JSON or does not match the expectation schema … "invalid" badge naming the problem and disable Save. "+ Finding skeleton" (shall) insert a template expectation." | AC-16 | modal helpers + component test |
| REQ-17 | "ЯКЩО … diff is empty or cannot be parsed …; an expectation names a file that is not in the case diff; `start_line` is below 1, or `start_line` is greater than `end_line`; a range touches no new-side line …; the case has no expectations … 422 naming the field" | AC-17 | `validateCase` unit; eval.it |
| REQ-18 | "ЯКЩО the case name already exists among that agent's cases … 409." | AC-18 | eval.it |
| REQ-19 | "… deletes a case and confirms the dialog … remove it from future runs. Past runs (shall) keep their frozen copy of it and still render." | AC-19 | eval.it |
| REQ-20 | "КОЛИ the set or the content of an agent's confirmed cases changes … increase that agent's dataset version by 1. Edits to draft cases (shall) not change it." | AC-20 | eval.it |
| REQ-21 | "ПОКИ a case is a draft … "Draft" badge and a "Confirm" action … and leave the case out of every run." | AC-21 | snapshot unit; EvalsTab test |
| REQ-22 | "КОЛИ the user starts an eval run … respond 202 with the run id and status `running`, after freezing a snapshot of: every confirmed case … and the dataset version; the agent version and its config …; each attached skill's id, version and body; the number of trials." | AC-22 | snapshot unit; eval.it |
| REQ-23 | "ЯКЩО the agent has no confirmed cases … 422 `no_eval_cases`." | AC-23 | eval.it |
| REQ-24 | "ЯКЩО a run for the same agent is already running … 409 `eval_run_in_progress` and the running run's id." | AC-24 | eval.it |
| REQ-25 | "ЯКЩО the agent does not exist or belongs to another workspace … 404." | AC-25 | eval.it |
| REQ-26 | "ПОКИ the agent is disabled, the system (shall) still accept eval runs for it." | AC-26 | eval.it |
| REQ-27 | "… review each case using only: the case's frozen diff; the case's PR title and description, as untrusted PR meta; the frozen system prompt, model, provider and strategy; the frozen skill bodies. No memory, repo-intel, callers, repo map or project context is used." | AC-27 | executor unit (`llm.calls`) |
| REQ-28 | "КОЛИ a case changes, is deleted or is added, or the agent's config or a skill changes after a run has started … keep that run's inputs and results exactly as they were frozen at start." | AC-28 | snapshot unit (verify:l06) |
| REQ-29 | "ПОКИ a run is running … progress as completed / total case executions. The client (shall) show "k/N cases" and disable "Run eval" / "Run all evals" for that agent." | AC-29 | executor unit; EvalsTab/detail tests |
| REQ-30 | "КОЛИ the user cancels a running run … stop before the next case; set status `cancelled`; keep the completed results and the cost spent; leave the run out of trends, the dashboard's latest run and Compare." | AC-30 | executor unit; eval.it |
| REQ-31 | "ЯКЩО the model call for a case fails after the structured-output retries, or its output is invalid … `errored` with the reason; leave it out of the metrics; continue …; finish the run as `partial` (or `failed` when every case errored)." | AC-31 | executor unit |
| REQ-32 | "ЯКЩО no API key is available for the agent's provider … `failed` with reason `missing_api_key` without executing any case." | AC-32 | executor unit |
| REQ-33 | "ЯКЩО the server stops while a run is `running` … at the next boot … `failed` with reason `interrupted`." | AC-33 | eval.it |
| REQ-34 | "… store and return for every run: status, start and finish time, duration; agent version, provider and model; skill ids and versions; dataset version, case count, trials; the metrics of AC-41 to AC-45; total cost in USD, flagged `cost_partial` when any execution's cost is unknown." | AC-34 | contract test; executor unit |
| REQ-35 | "ДЕ the user sets trials above 1 … run every case that many times; report each metric as the mean over trials; count a case as passed only if it passed in every trial, and show its "k/N trials passed"." | AC-35 | scoring unit; executor unit |
| REQ-36 | "ЯКЩО trials is outside 1–5 … 422." | AC-36 | contract test; eval.it |
| REQ-37 | "КОЛИ the user clicks "Run all agents" … start runs one after another for every agent … that has at least one confirmed case and no running run … return the started run ids and the skipped agents with their reasons" | AC-37 | eval.it |
| REQ-38 | "… score a run without calling any LLM or other network service. For the same expectations and findings, scoring (shall) always give the same result." | AC-38 | scoring unit (verify:l06) |
| REQ-39 | "… matching … only if: its file path equals the expectation's file, compared exactly after stripping a leading `./`; its inclusive line range overlaps … Severity, category, title and wording (shall) not affect the match." | AC-39 | scoring unit |
| REQ-40 | "… score a case's findings only against that case's own expectations." | AC-40 | scoring unit |
| REQ-41 | "… `must_find` … satisfied when at least one grounded finding of its case matches it. Several matching findings (shall) satisfy it once." | AC-41 | scoring unit |
| REQ-42 | "… `must_not_flag` … violated when at least one grounded finding … matches it. An "expect no findings" expectation … violated when its case produced any grounded finding." | AC-42 | scoring unit |
| REQ-43 | "recall = satisfied `must_find` / scored `must_find`; precision = satisfied `must_find` / (satisfied `must_find` + violated `must_not_flag`); grounding pass rate = grounded / (grounded + dropped) … Each metric (shall) be null when its denominator is 0." | AC-43 | scoring unit |
| REQ-44 | "… "invalid citations" … and "unlabelled findings" … as separate counts. Neither (shall) enter recall or precision." | AC-44 | scoring unit |
| REQ-45 | "… case as passed when every `must_find` expectation is satisfied and no `must_not_flag` expectation is violated, and report cases passed as X/Y." | AC-45 | scoring unit |
| REQ-46 | "The client (shall) show a null metric as "—" with the tooltip "no data in this run", and never as 0%." | AC-46 | MetricValue test |
| REQ-47 | "КОЛИ two runs on the same frozen cases receive model outputs that differ in which expectations they match … different recall or precision" | AC-47 | scoring unit (verify:l06) |
| REQ-48 | ""Evals" tab in the AgentEditor (kept in `?tab=evals`) with: tiles …; the case list …; the buttons "Run all evals" and "+ New eval case"; the link "View full dashboard →"." | AC-48 | EvalsTab test |
| REQ-49 | "ЯКЩО the agent has no cases … empty state that explains both ways to add cases … ЯКЩО it has cases but no finished run … tiles (shall) show "—" and every case "never run"." | AC-49 | EvalsTab test |
| REQ-50 | "… agent eval detail page (`/eval/agents/:id`) with: an agent switcher and a date range of 7, 30 or 90 days (default 30); "Run eval"; KPI tiles with sparklines and deltas; a metric trend chart; a paginated "Recent runs" table …" | AC-50 | AgentEvalDetail test |
| REQ-51 | "КОЛИ the latest finished run has a lower recall, precision or grounding pass rate than the previous finished run on the same dataset version … banner naming each metric that dropped, the drop in points and the agent versions involved." | AC-51 | helper unit; banner test |
| REQ-52 | "The client (shall) enable "Compare" only when exactly two finished runs are selected." | AC-52 | RunsTable test |
| REQ-53 | "КОЛИ the user compares two runs … old → new with the delta …; both runs' agent version, model, dataset version, trials and skill versions, with changed values highlighted; a line diff of the two frozen system prompts." | AC-53 | CompareModal test; lineDiff unit |
| REQ-54 | "ЯКЩО the compared runs or trend points have different dataset versions … warning "Different case sets — metrics are not directly comparable" in Compare and on the trend chart, and mark the affected trend points." | AC-54 | CompareModal/TrendChart tests |
| REQ-55 | "ЯКЩО the two runs belong to different agents or either run is not finished … reject the comparison with 422." | AC-55 | eval.it |
| REQ-56 | "… sidebar item "Eval Dashboard" under Skills Lab, opening `/eval`, with: one card per agent …; "Run all agents"; the 20 most recent runs across all agents with their status" | AC-56 | EvalDashboardView test |
| REQ-57 | "… one trend point per finished run in the selected range. Each point's tooltip shows the model, agent version, dataset version, skill versions, cost and trials." | AC-57 | TrendChart test |
| REQ-58 | "… label the third metric "Grounding pass rate" everywhere, with the tooltip "Share of findings whose citation points at a real diff line (citation accuracy)"." | AC-58 | component tests; messages review |
| REQ-59 | "ЯКЩО a run status or progress request fails … keep the last known state, show a "Connection lost — retrying" note and retry. It (shall) not mark the run as failed." | AC-59 | hook + component test |
| REQ-60 | "ЯКЩО a case or agent name is longer than its row … truncate it with an ellipsis and show the full name in a tooltip." | AC-60 | component test (`title` attr) |
| REQ-61 | "… scope every eval route to the current workspace. An id from another workspace (shall) give 404." | AC-61 | eval.it |
| REQ-62 | "… validate every eval route's params and body with the shared zod contracts and reject invalid input with 422 before any handler logic." | AC-62 | eval-routes unit (app.inject) |
| REQ-63 | "… rate-limit run-starting routes to at most 5 requests per minute." | AC-63 | eval-ratelimit.it (NODE_ENV=development) |
| REQ-64 | "КОЛИ an agent is deleted … delete its eval cases and eval runs." | AC-64 | eval.it |
| REQ-65 | "… keep the eval contracts in `server/src/vendor/shared` and `client/src/vendor/shared` identical, checked by a test." | AC-65 | eval-contracts-parity unit (verify:l06) |
| REQ-66 | "КОЛИ the database is seeded … at least 8 confirmed curated cases for "Security Reviewer", including at least one `must_find`, one `must_not_flag` and one "expect no findings" case." | AC-66 | seed-evals.it + seed-data unit |
| REQ-67 | "КОЛИ the user runs `cd server && pnpm verify:l06` with no API keys and no network … pass, checking at least: scoring …; frozen snapshot …; contract parity …; that the spec file `specs/2026-12-09-eval-pipeline.md` exists; the server typecheck. DB-backed checks (shall) be skipped, not failed, when Docker is unavailable." | AC-67 | run the script |
| REQ-68 | "The client (shall) render case diffs, PR meta, expectation fields and model-produced finding text as plain text, never as HTML or executed markdown." | AC-68 | component test with `<img onerror>` payload |
| REQ-69 | "… pass a case's diff and PR meta to the model only through the same untrusted, delimiter-wrapped prompt slots and `INJECTION_GUARD` that product reviews use." | AC-69 | executor unit (`llm.calls` prompt) |
| REQ-70 | "The sensitivity test is a manual real-model procedure (baseline → changed prompt → deliberately bad prompt), with results recorded in the PR" | spec Open questions; prompt | manual; PR body |
| REQ-71 | "Cases inside a run execute sequentially … "Run all agents" also runs agents one after another." | spec NFR | executor unit (call order) |
| REQ-72 | "the UI states the case count and trials before starting." | spec NFR | EvalsTab/detail test |
| REQ-73 | "Run history pages hold 20 rows; the dashboard's recent list holds 20 rows." | spec NFR | eval.it |
| REQ-74 | 1,500-changed-line cap also applies to `POST`/`PATCH` of any case (422 `case_diff_too_large`). | Q4 | eval.it |
| REQ-75 | All eval contracts live in a new `contracts/eval.ts`, byte-identical in both `vendor/shared` copies; the parity test compares that file. | Q1 | parity unit |
| REQ-76 | "Run all": every eligible run row is created up front as `running`; runs execute sequentially; cancelling a not-yet-started run marks it `cancelled` without executing it. | Q2 | executor unit; eval.it |
| REQ-77 | The frozen-snapshot check is hermetic (`RunSnapshot` + fake store); the DB `.it` test is optional; `verify:l06` = vitest on scoring + snapshot + parity + spec-presence (+ eval `.it`, skipped without Docker) `&& tsc --noEmit`. | Q3 | run the script |
| REQ-78 | Per-agent dataset version is stored in an eval-owned table `eval_datasets`, not an `agents` column. | R1 | schema review |
| REQ-79 | Deletion and uniqueness are enforced by the DB: `agent_id` FK ON DELETE CASCADE on `eval_cases`/`eval_runs`/`eval_datasets`; `source_finding_id` FK ON DELETE SET NULL + unique; `eval_run_results.case_id` without FK (frozen copy in the run); partial unique `eval_runs(agent_id) WHERE status='running'`; unique `(agent_id, name)` on cases. | R2 | schema review; eval.it |
| REQ-80 | `GET /eval-runs/:id` (polling) has `config: { rateLimit: false }`. | R3 | route review |
| REQ-81 | Reuse instead of re-implement: diff parser for validation and line counting; `reviewPullRequest` with `checkCancelled`; product-review prompt split (title in task line, body in `prDescription`) via an eval-local task line; boot reaper pattern. | R4 | architecture review |

## Non-goals
- NON-01 LLM-as-judge in the base match.
- NON-02 Running a single case outside a run, "Run on save", "Promote vN".
- NON-03 Eval cases owned by skills and the skill Evals tab (D7); only `owner_kind='agent'` is used.
- NON-04 MCP tools for evals (no `mcp/` change).
- NON-05 Comparing runs of different agents.
- NON-06 Running evals from CI, scheduled runs, parallel case execution.
- NON-07 Any change to the `evals/` package.
- NON-08 Feeding memory, repo-intel, callers, repo map or project context into eval runs.
- NON-09 Stats and CI tabs in the AgentEditor tab bar. No reviewer-core change.

## Execution mode
multi

## Context used
- `CLAUDE.md` (root), `server/CLAUDE.md`, `client/CLAUDE.md`, `reviewer-core/CLAUDE.md`.
- `server/INSIGHTS.md` entries that matter:
  - vendor/shared drift (eval-ci, knowledge);
  - skill reaches the prompt only if linked AND `skills.enabled` (`formatSkillBlocks`);
  - `buildApp` reaps `running` rows on boot, so tests insert in-flight rows after building the app;
  - `checks.sh boundaries` fails on old violations in edited files; put new routes in a new plugin;
  - rate limit is not registered under `NODE_ENV=test` (429 test = `.it` with `NODE_ENV=development`);
  - 429 arrives with code `internal_error` (key on the HTTP status);
  - Rancher Desktop `dockerAvailable()` false positive;
  - `db:generate` PATH workaround (`./node_modules/.bin/drizzle-kit generate`);
  - `Provider` TDZ in `knowledge.ts` (a schema using it must come after it);
  - Drizzle text enums are TS-only;
  - real-keys hazard in `.it` tests.
- `client/INSIGHTS.md` entries that matter:
  - `ui` `Tabs` render plain buttons;
  - `Icon` map has no `Pencil` (use `Edit`); verify any new icon name exists in `vendor/ui/icons.tsx`;
  - no `user-event` (use `fireEvent`);
  - query-level `retry` overrides the test client;
  - `apiFetch` network errors are `ApiError` status 0;
  - runtime `@devdigest/shared` imports need `next dev` verification;
  - `[id]` bracket paths break vitest path filters (use a substring);
  - FormField labels are not linked to inputs;
  - `SEVERITY_RANK` in `src/lib/severity.ts`.
- Code facts (doc vs code: code wins):
  - `server/src/db/schema/eval.ts` has template `eval_cases`/`eval_runs`, both empty.
  - `findings`/`reviews` (`server/src/db/schema/reviews.ts`): `reviews.agent_id` is nullable and has no FK.
  - `pr_files.patch` and `pull_requests.title/body` live in `server/src/db/schema/pulls.ts`.
  - `agents.version`, `skills.version`.
  - `container.agentsRepo.getById` / `linkedSkills`.
  - `container.llm(id)` throws `ConfigError` when the key is missing.
  - `parseUnifiedDiff` lives in `server/src/adapters/git/diff-parser.ts` (pure; imported directly by `modules/reviews/diff-loader.ts`).
  - `reviewer-core/src/review/run.ts` `ReviewInput`/`ReviewOutcome` (`dropped`, `costUsd`, `checkCancelled`).
  - `assemblePrompt` marks `task` untrusted and wraps `prDescription`.
  - `client/src/vendor/ui/charts/{Sparkline,LineChart,MetricCard}.tsx` exist.
  - Nav lives in `client/src/vendor/ui/nav.ts`; `activeKeyFor` already maps `/eval*` → `eval` (`client/src/components/app-shell/helpers.ts`).
  - `client/messages/en/eval.json` holds template strings ("Citation", "Traces").
  - `checks.sh` `contracts-sync` compares changed hunks of both vendor copies.

## Affected modules
| Package | Path | New/modify | Reuse |
|---|---|---|---|
| server+client | `{server,client}/src/vendor/shared/contracts/eval.ts` | new | `Severity` from `findings.ts`, `Provider` from `knowledge.ts` |
| server+client | `{server,client}/src/vendor/shared/index.ts` | modify (export `./contracts/eval.js`) | |
| server+client | `{server,client}/src/vendor/shared/contracts/{knowledge,eval-ci}.ts` | modify (remove template `EvalPerTrace`, `EvalRun`, `EvalCase`, `EvalCaseInput`, `EvalRunRecord`, `EvalRunResult`, `EvalTrendPoint`, `EvalDashboard`; identical hunks) | keep `EvalOwnerKind` in `knowledge.ts` |
| server | `server/test/contracts.test.ts` | modify (EvalRun fixture → new `EvalRunSummary`) | |
| server | `server/src/db/schema/eval.ts` | modify (`eval_cases`, `eval_runs`, new `eval_run_results`, `eval_datasets`) | |
| server | `server/src/db/migrations/**` | generated only (`db:generate`) | |
| server | `server/src/modules/eval/{routes,service,repository,run-executor,ports,helpers,scoring,constants,types}.ts` | new | `getContext`, `IdParams` (`modules/_shared`), `AppError`/`NotFoundError`, `container.agentsRepo`, `container.llm`, `parseUnifiedDiff`, `reviewPullRequest`, `MockLLMProvider` |
| server | `server/src/modules/index.ts` | modify (+ `eval`) | |
| server | `server/src/app.ts` | modify (eval reaper next to `reapStaleRuns`) | |
| server | `server/src/db/seed.ts`, `server/src/db/seed-evals.ts` | modify / new | `seed-skills.ts` pattern |
| server | `server/package.json` | modify (`verify:l06` script; no deps) | |
| server | `server/test/eval-*.test.ts`, `server/test/eval*.it.test.ts` | new | `test/helpers/pg.ts`, `adapters/mocks.ts` |
| client | `client/src/lib/hooks/eval.ts` (+ test) | new | `api` from `src/lib/api.ts` |
| client | `client/src/lib/eval-metrics.ts` (+ test) | new (cross-feature pure helpers) | |
| client | `client/src/components/eval-case-editor/` | new (used by PR page and agents route) | `@devdigest/ui` Modal/Tabs/Badge |
| client | `client/src/components/eval-metrics/` | new (MetricValue, MetricTiles; used by `/agents` and `/eval`) | `vendor/ui/charts` |
| client | `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingCard/` | modify + `_components/EvalCaseAction/` | |
| client | `client/src/app/agents/[id]/page.tsx`, `.../AgentEditor/{constants.ts,AgentEditor.tsx}` + `_components/EvalsTab/` | modify / new | |
| client | `client/src/app/eval/page.tsx` + `_components/EvalDashboardView/` | new | |
| client | `client/src/app/eval/agents/[id]/page.tsx` + `_components/AgentEvalDetail/` | new | `LineChart`, `Sparkline` |
| client | `client/src/vendor/ui/nav.ts` | modify (Eval Dashboard item) | |
| client | `client/messages/en/{eval,agents,prReview}.json` | modify | |

## Contracts
All in `contracts/eval.ts`, byte-identical in both copies (REQ-65, REQ-75). Snake_case fields; ids are uuid strings; timestamps are ISO strings.

Schemas:
- `EvalExpectationKind = enum['must_find','must_not_flag']`.
- `EvalRangeExpectation = { kind, file: string.min(1), start_line: int ≥1, end_line: int ≥1, severity?: Severity.nullish, category?: string.nullish, title?: string.nullish }` with a refine `start_line ≤ end_line` (REQ-15, REQ-17).
- `EvalWholeDiffExpectation = { kind: literal 'must_not_flag', scope: literal 'whole_diff' }`. This is "expect no findings".
- `EvalExpectation = union(range, whole_diff)`.
- `EvalExpectations = array(EvalExpectation).min(1)`.
- `EvalCaseStatus = enum['draft','confirmed']`.
- `EvalPrMeta = { title: string, description: string.nullable }`.
- `EvalCaseLastResult = { run_id, status: 'passed'|'failed'|'errored', trials_passed, trials_total, expected_count, found_count }`.
- `EvalCase = { id, agent_id, name, status, input_diff, input_files: string[], pr_meta, expectations, source_finding_id: nullable, notes: nullable, created_at, updated_at, last_result: EvalCaseLastResult.nullable }`.
- `EvalCaseInput = { name: string.trim.min(1).max(120), input_diff: string.min(1), pr_meta: EvalPrMeta, expectations: EvalExpectations, notes?: string.nullish, source_finding_id?: uuid }`.
- `EvalCasePatch`: the same fields optional, plus `status?: literal 'confirmed'`, `.strict()`.
- `EvalCasePreviewQuery = { scope: enum['pr','file'].default('pr') }`.
- `EvalCasePreview = { agent_id, agent_name, source_finding_id, status: EvalCaseStatus, suggested_name, input_diff, input_files, pr_meta, expectations, changed_lines: int, too_large: boolean }`.
- `FindingEvalLinks = { links: { finding_id, case_id }[] }`.
- `EvalRunStatus = enum['running','succeeded','partial','failed','cancelled']`.
- `EvalRunReason = enum['missing_api_key','interrupted','all_errored','cancelled_by_user'].nullable`.
- `EvalMetrics = { recall, precision, grounding_pass_rate: number 0..1 nullable; cases_passed, cases_scored, invalid_citations, unlabelled_findings: int }`.
- `EvalSkillRef = { id, name, version: int }`.
- `EvalRunSummary = { id, agent_id, agent_name, status, reason, started_at, finished_at: nullable, duration_ms: nullable, agent_version, provider: Provider, model, strategy, skills: EvalSkillRef[], dataset_version, case_count, trials, progress: { completed, total }, metrics: EvalMetrics.nullable, cost_usd: nullable, cost_partial: boolean }`.
- `EvalCaseResult = { case_id, case_name, status: 'passed'|'failed'|'errored', trials_passed, trials_total, errors: string[], expected_count, found_count, findings: { file, start_line, end_line, severity, category, title }[] }`.
- `EvalRunDetail = EvalRunSummary & { system_prompt, results: EvalCaseResult[] }`.
- `EvalRunStartInput = { trials: int.min(1).max(5).default(1) }` (REQ-36).
- `EvalRunStarted = { run_id, status: literal 'running' }`.
- `EvalRunAllResult = { started: { agent_id, run_id }[], skipped: { agent_id, reason: enum['no_eval_cases','eval_run_in_progress'] }[] }`.
- `EvalRunListQuery = { since?: datetime, cursor?: string }`.
- `EvalTrendPoint = { run_id, ran_at, recall, precision, grounding_pass_rate (nullable), cases_passed, cases_scored, model, agent_version, dataset_version, skills: EvalSkillRef[], cost_usd, trials }`.
- `EvalRunPage = { runs: EvalRunSummary[] (≤20), next_cursor: string.nullable, trend: EvalTrendPoint[] }`. `trend` holds finished runs (`succeeded`|`partial`) since `since`.
- `EvalCompareQuery = { a: uuid, b: uuid }`.
- `EvalCompare = { a: EvalRunDetail without results, b: same, delta: { recall, precision, grounding_pass_rate: number.nullable (points), cost_usd: number.nullable }, same_dataset: boolean }`.
- `EvalDashboard = { agents: { agent_id, name, provider, model, enabled, running_run_id: nullable, latest: EvalRunSummary.nullable, sparkline: { recall, precision, grounding_pass_rate }[] }[], recent_runs: EvalRunSummary[] (≤20) }`.
- Error codes (AppError codes, not schemas): `finding_not_acted_on` (422), `finding_has_no_agent` (422), `finding_file_has_no_patch` (422), `case_diff_too_large` (422), `eval_case_exists` (409, `details.case_id`), `eval_case_name_taken` (409), `invalid_case` (422, `details.field`), `no_eval_cases` (422), `eval_run_in_progress` (409, `details.run_id`), `compare_invalid` (422).

API (all workspace-scoped; params via `IdParams`):

| Method | Path | Body / query | Response | Notes |
|---|---|---|---|---|
| GET | `/findings/:id/eval-case/preview` | `EvalCasePreviewQuery` | `EvalCasePreview` | writes nothing; `too_large` flags the full-PR scope; 422 only if `scope=file` still exceeds the cap |
| GET | `/pulls/:id/eval-case-links` | — | `FindingEvalLinks` | for "Eval case exists" (REQ-08) |
| POST | `/agents/:id/eval-cases` | `EvalCaseInput` | 201 `EvalCase` | status confirmed unless `source_finding_id` is dismissed (→ draft) |
| GET | `/agents/:id/eval-cases` | — | `EvalCase[]` | |
| GET | `/eval-cases/:id` | — | `EvalCase` | |
| PATCH | `/eval-cases/:id` | `EvalCasePatch` | `EvalCase` | |
| DELETE | `/eval-cases/:id` | — | `{ ok: true }` | |
| POST | `/agents/:id/eval-runs` | `EvalRunStartInput` | 202 `EvalRunStarted` | rateLimit 5/min |
| POST | `/eval-runs/run-all` | `EvalRunStartInput` | 202 `EvalRunAllResult` | rateLimit 5/min |
| GET | `/agents/:id/eval-runs` | `EvalRunListQuery` | `EvalRunPage` | |
| GET | `/eval-runs/compare` | `EvalCompareQuery` | `EvalCompare` | register before `/eval-runs/:id` |
| GET | `/eval-runs/:id` | — | `EvalRunDetail` | `rateLimit: false` (REQ-80) |
| POST | `/eval-runs/:id/cancel` | — | `{ ok: true }` | |
| GET | `/eval/dashboard` | — | `EvalDashboard` | |

DB (`server/src/db/schema/eval.ts`; migration only from `pnpm db:generate`, applied with `pnpm db:migrate`; tables are empty, so drops are safe):

`eval_cases`:
- keep `id`, `workspace_id`, `owner_kind` (default `'agent'`), `name`, `input_diff` (NOT NULL), `input_files` jsonb string[], `input_meta` jsonb `EvalPrMeta`, `expected_output` jsonb `EvalExpectation[]`, `notes`;
- drop `owner_id`;
- add `agent_id` uuid FK agents ON DELETE CASCADE, `status` text enum default `'draft'`, `source_finding_id` uuid FK findings ON DELETE SET NULL, `created_at`, `updated_at`;
- unique `(agent_id, name)`; unique `(source_finding_id)`; index `(agent_id, status)`.

`eval_datasets`:
- `agent_id` PK FK agents CASCADE, `workspace_id` FK CASCADE, `version` int NOT NULL default 0.

`eval_runs` (rebuilt):
- `id`, `workspace_id`, `agent_id` FK CASCADE, `status`, `reason`, `started_at`, `finished_at`, `trials`, `dataset_version`, `case_count`, `agent_version`, `provider`, `model`, `strategy`;
- `snapshot` jsonb `{ system_prompt, skills: {id,name,description,version,body}[], cases: {case_id,name,input_diff,pr_meta,expectations}[] }`;
- `progress_completed`, `progress_total`;
- `recall`, `precision`, `grounding_pass_rate` double nullable;
- `cases_passed`, `cases_scored`, `invalid_citations`, `unlabelled_findings` int;
- `cost_usd` double nullable, `cost_partial` bool;
- partial unique `(agent_id) WHERE status='running'`; index `(agent_id, started_at desc)`; index `(workspace_id, started_at desc)`.

`eval_run_results`:
- `id`, `run_id` FK eval_runs CASCADE, `case_id` uuid (no FK), `case_name`, `trial`, `status`, `error`;
- `findings` jsonb, `grounded_count`, `dropped_count`, `outcomes` jsonb, `duration_ms`, `cost_usd` nullable;
- index `(run_id)`.

## Skills for implementation

| Skill | Rules that apply | Steps |
|---|---|---|
| `zod` | `z.unknown` not `z.any`; enums for fixed sets; string validations at definition (`trim().min(1)`, `int().min(1).max(5)`); `safeParse` for user input (client JSON editor); `z.input` type for callers of `.default()` fields; define `EvalRangeExpectation` after imported `Severity`; `Provider` imported, not redeclared | 1, 12 |
| `onion-architecture` | routes: zod schema + one service call, no rules inline; service owns the use case and the transaction and imports no `drizzle-orm`/`db/schema`/`fastify`; `scoring.ts`/`helpers.ts` pure (no `Date.now()`; clock injected); repository is the only code knowing tables and returns module types, not `$inferSelect`; errors are `AppError` subclasses mapped in `app.ts`; other modules through `container.agentsRepo`, not their files; executor takes narrow ports (`ports.ts` justified: fake needed for the hermetic snapshot test); test per ring | 2–9 |
| `fastify-best-practices` | plugin per module; `withTypeProvider<ZodTypeProvider>()`; `schema: { params, body, querystring }`; per-route `config.rateLimit`; `reply.code(202)`/`201`; tests via `app.inject` | 6 |
| `drizzle-orm-patterns` | schema in `db/schema/eval.ts`; `db.transaction` opened in the service, `tx` passed to repository methods (optional `tx` param); conditional updates with `.returning()` for cancel/finish; migrations via drizzle-kit only | 2, 4 |
| `postgresql-table-design` | `timestamptz`; `text` for strings; NOT NULL where required; index FK columns manually (`agent_id`, `run_id`, `source_finding_id`); partial unique index for single running run; jsonb only for semi-structured snapshot/findings; `double precision` for metrics (cost stays `double precision` to match existing `cost_usd` columns) | 2 |
| `unit-testing` | fixed clock (`vi.setSystemTime`); cleanup after each test (`app.close()`); fake only I/O (LLM via `MockLLMProvider`, fake `EvalRunStore`); assert on `llm.calls`; never mock scoring/helpers; a behaviour comment directly above every `expect` | 3, 5, 7, 9, 13–19 |
| `frontend-ui-architecture` | colocate, promote on second consumer (`components/eval-case-editor`, `components/eval-metrics`, `lib/eval-metrics.ts` are used by ≥2 routes); pages thin; one folder per component with `index.ts`; no `fetch` in components, hooks in `src/lib/hooks/eval.ts` with a key factory; pure logic in `helpers.ts` with tests; contracts from `@devdigest/shared`; strings in `messages/`; no sibling-route imports | 12–19 |
| `react-best-practices` | derive, don't store (selection → `canCompare`, deltas, banner computed in render/helpers); no `useState`+`useEffect` sync; state at the lowest owner; URL for `range`, `cursor`, `?tab=`; ≤200 lines per component | 14–19 |
| `next-best-practices` | `"use client"` pages using hooks; `useParams`/`useSearchParams` client-side; route `app/eval/agents/[id]/page.tsx`; no async client components | 17–18 |
| `react-testing-library` | behaviour over implementation; fewer, longer flow tests; mock at the HTTP/hook boundary only; `fireEvent` (no user-event); `getByRole("button")` for `ui` Tabs | 13–19 |

## Steps

1. **Eval contracts.**
   - REQ-15, REQ-36, REQ-62, REQ-65, REQ-75.
   - Files:
     - new `server/src/vendor/shared/contracts/eval.ts` and an identical `client/src/vendor/shared/contracts/eval.ts` (shapes in Contracts);
     - export from both `index.ts`;
     - remove the template eval shapes from both `knowledge.ts` and `eval-ci.ts` with identical hunks: diff both copies first, keep `EvalOwnerKind`, and drop the `EvalRun` import in `eval-ci.ts`;
     - update the `EvalRun` case in `server/test/contracts.test.ts` to parse an `EvalRunSummary` fixture, plus `EvalExpectation` whole_diff/range/reversed-range cases and `EvalRunStartInput` trials 0/6.
   - Skills: zod.
   - Tests: contracts.test.ts additions.
   - Depends on: none. Track: contract.

2. **Schema and migration.**
   - REQ-12, REQ-18, REQ-24, REQ-64, REQ-78, REQ-79.
   - Files: edit `server/src/db/schema/eval.ts` per Contracts/DB; run `pnpm db:generate` (INSIGHTS workaround: `./node_modules/.bin/drizzle-kit generate` with nvm node on PATH). Commit the generated SQL unedited. Check `server/src/db/rows.ts` and `server/src/db/schema.ts` re-exports.
   - Skills: drizzle-orm-patterns, postgresql-table-design.
   - Tests: covered by step 9.
   - Depends on: 1. Track: server.

3. **Pure scoring** (`modules/eval/scoring.ts`).
   - REQ-35, REQ-38–REQ-45, REQ-47.
   - Functions:
     - `normalizePath(p)`;
     - `scoreExecution(expectations, groundedFindings, droppedCount) → { outcomes: {index, kind, satisfied|violated}[], matchedFindingIdx, unlabelled, invalidCitations, passed }`;
     - `aggregateRun(executions: {caseId, trial, status, score?}[], trials) → EvalMetrics + per-case {trials_passed, trials_total, status}`.
   - Rules:
     - per-trial metrics are computed, then averaged over the trials with a non-null value (null if none);
     - an errored execution is excluded from the metrics;
     - a case passes only if every trial passed;
     - a case whose trials all errored is `errored`.
   - Tests: `server/test/eval-scoring.test.ts` with ≥1 case per AC-38..47 and L1–L9, including:
     - exact `./` stripping;
     - inclusive overlap edges;
     - severity ignored;
     - duplicate findings counted once;
     - whole_diff violated by any grounded finding;
     - null denominators;
     - two different outputs → different recall/precision (AC-47);
     - a module-level assertion that scoring imports nothing from adapters (no LLM).
   - Skills: onion (domain), unit-testing. Depends on: 1. Track: server.

4. **Case validation and preview helpers** (`modules/eval/helpers.ts`, pure).
   - REQ-01, REQ-02, REQ-10, REQ-11, REQ-15, REQ-17, REQ-74, REQ-81.
   - Functions:
     - `countChangedLines(diff)`;
     - `validateCase(input, parsedDiff) → {ok} | {field, message}`. Rules: empty or unparseable diff; file not in diff; range touching no new-side hunk line; no expectations;
     - `suggestCaseName(finding, existingNames)` (slug of title, `-2` suffix for uniqueness);
     - `buildPreviewDiff(prFiles, scope, findingFile)` (joins `pr_files.patch` in the same format as `modules/reviews/diff-loader.ts`; `scope=file` keeps only the finding's file);
     - `evalTaskLine(prTitle)` (same wording as `reviews/helpers.ts` `taskLine`, minus number/author; eval must not import reviews internals);
     - `formatFrozenSkills(skills)` (same `### Skill: name\ndescription\n\nbody` format as `formatSkillBlocks`, input already filtered to enabled linked skills);
     - `MAX_CASE_CHANGED_LINES = 1500` in `constants.ts`.
   - Diff parsing via `parseUnifiedDiff` (`adapters/git/diff-parser.ts`, pure, as `diff-loader.ts` imports it). The service parses and passes the `UnifiedDiff` to helpers.
   - Tests: `server/test/eval-helpers.test.ts`. Skills: onion, unit-testing. Depends on: 1. Track: server.

5. **Ports and run executor** (`modules/eval/ports.ts`, `modules/eval/run-executor.ts`).
   - REQ-22, REQ-27–REQ-32, REQ-34, REQ-35, REQ-69, REQ-71, REQ-76, REQ-77.
   - `ports.ts` defines `EvalRunStore`:
     - `getRun(runId) → { status, snapshot fields }`;
     - `isCancelled(runId)`;
     - `saveResult(runId, row)`;
     - `setProgress(runId, completed)`;
     - `finish(runId, status, reason, metrics, cost, costPartial, finishedAt)`.
   - Executor constructor: `(store, llmFor: (provider) => Promise<LLMProvider>, clock: () => Date)`.
   - `execute(runId)`, then `executeChain(runIds)` for run-all:
     - resolve `llmFor(provider)`; `ConfigError` → `finish('failed','missing_api_key')` with no case executed;
     - for each frozen case × trial, sequentially:
       - check `isCancelled` before the case; a cancelled run stops and keeps its results and cost;
       - call `reviewPullRequest({ systemPrompt, model, diff: parseUnifiedDiff(case.input_diff), llm, strategy, skills: formatFrozenSkills(...) only if non-empty, prDescription only if non-empty, task: evalTaskLine(title), checkCancelled })`. No memory/specs/callers/repoMap/intent;
       - on throw → `errored` with message, then continue;
       - score with step 3; save the result; increment progress;
     - finish: `succeeded`, `partial` (some errored), or `failed` with `all_errored`; set `cost_partial` if any `costUsd === null`;
     - in the chain, a run already `cancelled` before start is skipped.
   - Tests (`server/test/eval-run-executor.test.ts`, `MockLLMProvider` + in-memory fake store):
     - prompt contains the diff inside an untrusted wrapper and `INJECTION_GUARD`;
     - no memory/specs sections;
     - sequential call order;
     - cancel mid-run;
     - errored → partial / failed;
     - missing key → no `llm.calls`;
     - trials 2 → 2×N calls;
     - `cost_partial`.
   - `server/test/eval-snapshot.test.ts` (verify:l06): start a run via the service with a fake store, then mutate the fake case/agent/skill, execute, and assert `llm.calls` saw the frozen diff/prompt/skill body (REQ-28).
   - Skills: onion (application, narrow deps, clock injected), unit-testing. Depends on: 3, 4. Track: server.

6. **Repository** (`modules/eval/repository.ts`).
   - REQ-03, REQ-04, REQ-08–REQ-10, REQ-12, REQ-19–REQ-21, REQ-24, REQ-30, REQ-33, REQ-34, REQ-37, REQ-61, REQ-73, REQ-79.
   - Workspace-scoped queries; methods take an optional `tx`.
   - Case CRUD. Unique violations are translated to `AppError` 409:
     - `eval_case_exists` with the existing id;
     - `eval_case_name_taken`;
     - `eval_run_in_progress` (from the partial index) with the running id.
   - `bumpDatasetVersion(agentId, tx)` (upsert +1).
   - Read-only preview loaders: finding → review (agent_id) → pull (title, body) → pr_files patches, plus whether the agent exists.
   - `EvalRunStore` implementation, including a conditional `cancelIfRunning` and `finish ... where status='running'` (a cancelled run stays cancelled).
   - `reapStaleRunning()` → `failed/interrupted`.
   - List runs with cursor `(started_at,id)` and a page of 20; trend since date; compare loader; dashboard (agents + latest finished + last 10 finished for sparkline + 20 recent).
   - `last_result` per case from the latest finished run of the agent.
   - Returns module types from `types.ts`.
   - Skills: drizzle, onion. Depends on: 2. Track: server.

7. **Service** (`modules/eval/service.ts`).
   - REQ-01–REQ-14, REQ-17–REQ-26, REQ-30, REQ-37, REQ-51 (server provides data only), REQ-55, REQ-61, REQ-74, REQ-76.
   - Takes `(repo, agentsRepo, executor, clock)`, not the whole `Container`.
   - `preview(ws, findingId, scope)`:
     - 404;
     - 422 `finding_not_acted_on` if neither `accepted_at` nor `dismissed_at`;
     - 422 `finding_has_no_agent`;
     - 409 `eval_case_exists`;
     - 422 `finding_file_has_no_patch`;
     - `too_large` flag; 422 `case_diff_too_large` only when `scope=file` still exceeds the cap.
   - `createCase`:
     - validate (step 4) + cap (REQ-74);
     - with `source_finding_id`: re-check the preview guards; the owner must equal the review's agent; status = confirmed if accepted, draft if dismissed;
     - without it: status confirmed;
     - in a transaction, insert and bump the dataset version if confirmed.
   - `updateCase` / `deleteCase` bump the version only when the case is or becomes confirmed (REQ-20).
   - `startRun(ws, agentId, trials)`:
     - `agentsRepo.getById` (a disabled agent is allowed; 404 when missing);
     - confirmed cases → 422 `no_eval_cases`;
     - `linkedSkills` filtered to `skill.enabled`;
     - build the snapshot and insert the run in one transaction (409 from the index);
     - start `executor.execute(runId)` without awaiting; catch and log.
   - `runAll(ws, trials)`: create one row per eligible agent up front, collect skipped agents with reasons, then `executor.executeChain(ids)`.
   - `cancel`: `cancelIfRunning` (404 for another workspace).
   - `compare(a, b)`: 422 `compare_invalid` if the agents differ or either run is not `succeeded|partial`; deltas in points; `same_dataset`.
   - `reapStaleRuns()`.
   - Tests: through step 9 `.it` and `server/test/eval-service.test.ts` (fake repo) for guard ordering.
   - Skills: onion. Depends on: 4, 5, 6. Track: server.

8. **Routes and registration.**
   - REQ-22, REQ-61–REQ-63, REQ-80.
   - Files:
     - `modules/eval/routes.ts` with the API table. Per-route zod `params`/`body`/`querystring`; 202 for run starts and 201 for create; `config.rateLimit { max: 5, timeWindow: '1 minute' }` on both run-start routes; `rateLimit: false` on `GET /eval-runs/:id`; `/eval-runs/compare` and `/eval-runs/run-all` registered before `:id`. The plugin builds the repository, executor (store = repository, `llmFor = (p) => container.llm(p)`, clock `() => new Date()`) and service; this file is the module's composition point;
     - `modules/index.ts` (+ `eval`);
     - `app.ts`: call `EvalService.reapStaleRuns()` next to the existing reaper, in the same try/catch style.
   - Tests: `server/test/eval-routes.test.ts` (app.inject: invalid body or trials → 422 before the handler, with a mocks container, no DB).
   - Skills: fastify, onion. Depends on: 7. Track: server.

9. **Integration tests.**
   - REQ-01–REQ-14, REQ-17–REQ-26, REQ-30, REQ-33, REQ-37, REQ-55, REQ-61, REQ-63, REQ-64, REQ-73, REQ-74.
   - `server/test/eval.it.test.ts`:
     - uses `test/helpers/pg.ts`, gated by `dockerAvailable()` (`describe.skipIf`);
     - empty HOME and keys, `MockLLMProvider` override;
     - covers each listed AC, including PR delete → case unchanged, finding delete → link null, agent delete → cascade, and boot reap (insert the running row after `buildApp`, then rebuild).
   - `server/test/eval-ratelimit.it.test.ts`: `NODE_ENV=development`, 6th start → 429 (assert the status, not the code).
   - Skills: unit-testing (cleanup), drizzle. Depends on: 8. Track: server.

10. **Curated seed.**
    - REQ-66.
    - New `server/src/db/seed-evals.ts`: ≥8 confirmed Security Reviewer cases with hand-written diffs (≤1,500 changed lines), mixing:
      - `must_find`: hardcoded secret, SQL injection, SSRF, missing auth check, unsafe deserialization;
      - `must_not_flag`: env-read secret, parameterised query;
      - ≥1 whole_diff "expect no findings" clean refactor.
    - Each case validated with `validateCase` at seed time. Idempotent by `(agent_id, name)`; sets `eval_datasets.version`. Called from `server/src/db/seed.ts` after agents.
    - Tests: `server/test/seed-evals.test.ts` (pure: data passes `validateCase`, counts per kind) + `server/test/seed-evals.it.test.ts`.
    - Skills: drizzle, unit-testing. Depends on: 4, 6. Track: server.

11. **`verify:l06` script.**
    - REQ-65, REQ-67, REQ-77.
    - `server/test/eval-contracts-parity.test.ts`: read both `contracts/eval.ts` files via `node:fs` with paths relative to the test file, and assert they are byte-equal.
    - `server/test/eval-spec-presence.test.ts`: `../specs/2026-12-09-eval-pipeline.md` exists.
    - `server/package.json` script: `"verify:l06": "vitest run test/eval-scoring.test.ts test/eval-snapshot.test.ts test/eval-contracts-parity.test.ts test/eval-spec-presence.test.ts test/eval.it.test.ts && tsc --noEmit -p tsconfig.json"`.
    - No new dependency.
    - Skills: unit-testing. Depends on: 3, 5, 9. Track: server.

12. **Client data layer.**
    - REQ-29, REQ-59, REQ-62.
    - `client/src/lib/hooks/eval.ts`:
      - key factory `evalKeys`;
      - hooks `useEvalCasePreview(findingId, scope, enabled)`, `useFindingEvalLinks(prId)`, `useEvalCases(agentId)`, `useEvalCase(id)`, `useCreateEvalCase`, `useUpdateEvalCase`, `useDeleteEvalCase`, `useStartEvalRun`, `useRunAllEvals`, `useCancelEvalRun`, `useEvalRuns(agentId, since, cursor)`, `useEvalRun(id)`, `useEvalCompare(a, b)`, `useEvalDashboard()`;
      - `useEvalRun` sets `refetchInterval` to 2000 ms while `status === 'running'`, keeps previous data on error, retries network errors (`ApiError` status 0) and 5xx/429, and exposes `connectionLost` = an error is present while the last data is shown;
      - mutations invalidate the cases, runs and dashboard keys.
    - `client/src/lib/eval-metrics.ts` (pure):
      - `formatPct(null) → "—"`;
      - `deltaPoints(a, b)`;
      - `regressionDrops(latest, previous)` (same dataset only, REQ-51);
      - `latestFinished(runs)` (excludes cancelled/failed);
      - `isFinished`.
    - Tests: `eval.test.ts`, `eval-metrics.test.ts`.
    - Skills: frontend-ui-architecture, zod, unit-testing. Depends on: 1. Track: client.

13. **Shared UI pieces.**
    - REQ-46, REQ-58, REQ-60, REQ-68.
    - `client/src/components/eval-metrics/`: `MetricValue` ("—" + tooltip "no data in this run"), `MetricTiles` (recall, precision, "Grounding pass rate" with the AC-58 tooltip, cases passed, delta in points, optional `Sparkline` from `vendor/ui/charts`), `RunStatusBadge`, `TruncatedText` (ellipsis + `title`).
    - All text rendered as React text nodes; no `dangerouslySetInnerHTML`; no markdown renderer.
    - Tests: component tests incl. an HTML payload rendered literally.
    - Skills: frontend-ui-architecture, react-testing-library. Depends on: 12. Track: client.

14. **Case editor modal** (`client/src/components/eval-case-editor/EvalCaseEditorModal/`).
    - REQ-01, REQ-02, REQ-11, REQ-13, REQ-14, REQ-16, REQ-21, REQ-68, REQ-72 (n/a), REQ-74. Design D6 (without Run case and Run on save).
    - Layout:
      - name field;
      - Input tabs Diff / Files / PR meta (plain `<pre>`);
      - "Expected output" JSON textarea, using `helpers.ts` `parseExpectations(text)` (JSON.parse + `EvalExpectations.safeParse` → a badge naming the first issue path; Save disabled when invalid);
      - "+ Finding skeleton" inserts a template range expectation; "Expect no findings" inserts the whole_diff expectation;
      - result box from `last_result` or "never run";
      - Draft notice when `status === 'draft'`;
      - too-large banner with "Trim to this file", which refetches the preview with `scope=file`.
    - Server 409/422 errors are shown inline with the field name.
    - Props: either a `preview` (create from finding) or a `caseId` / `agentId` (edit/new).
    - Tests: modal flow tests + `helpers.test.ts`.
    - Skills: frontend-ui-architecture, react-best-practices, react-testing-library, zod. Depends on: 12, 13. Track: client.

15. **FindingCard action.**
    - REQ-01, REQ-02, REQ-06–REQ-08. Design D1.
    - New `FindingCard/_components/EvalCaseAction/`:
      - button "Turn into eval case" (FlaskConical icon);
      - disabled + tooltip when not acted on, or when the review has no agent / the agent is missing (agent id from the finding's review DTO, checked against `useAgents`);
      - "Eval case exists" link to `/agents/<agent>?tab=evals&case=<id>` when `useFindingEvalLinks` has the finding;
      - opens `EvalCaseEditorModal` with the preview.
    - Wire it into `FindingCard.tsx`'s action row with minimal props. If the review's `agent_id` is not reachable from `FindingRecord`, pass it from the parent that renders the card (check the call sites).
    - Strings in `prReview.json`.
    - Tests: extend `FindingCard.test.tsx` + `EvalCaseAction.test.tsx`.
    - Skills: frontend-ui-architecture, react-testing-library. Depends on: 14. Track: client.

16. **AgentEditor Evals tab.**
    - REQ-05, REQ-13, REQ-19, REQ-21, REQ-29, REQ-48, REQ-49, REQ-60, REQ-72. Design D5 (without per-row Run, Stats, CI).
    - Add `evals` to `TABS` (`AgentEditor/constants.ts`) and to `VALID_TABS` (`agents/[id]/page.tsx`); render the tab in `AgentEditor.tsx`.
    - New `AgentEditor/_components/EvalsTab/` with `_components/EvalCaseRow/`:
      - tiles from the latest finished run (`MetricTiles`);
      - case list with status icon, mono name, "expected N finding(s), got M", tag, Draft badge + Confirm, Edit (modal), Delete (confirm dialog);
      - "Run all evals" shows the case count and trials (1–5 select) before starting, and is disabled with "k/N cases" while running;
      - "+ New eval case";
      - "View full dashboard →" → `/eval/agents/:id`;
      - empty state (REQ-49).
    - Opens the case from `?case=` if present.
    - Tests: `EvalsTab.test.tsx`; update `AgentEditor.test.tsx`.
    - Skills: frontend-ui-architecture, react-best-practices, react-testing-library. Depends on: 13, 14. Track: client.

17. **Eval Dashboard `/eval` and nav.**
    - REQ-30 (excluded from latest), REQ-46, REQ-56, REQ-58, REQ-60. Design D2.
    - `client/src/vendor/ui/nav.ts`: add `{ key: "eval", label: "Eval Dashboard", icon: <existing gauge-like icon>, href: "/eval" }` under SKILLS LAB. Verify the icon name exists in `vendor/ui/icons.tsx`.
    - `app/eval/page.tsx` (thin) + `app/eval/_components/EvalDashboardView/` with `_components/{AgentEvalCard,RecentRunsList}`:
      - "Run all agents" → result toast listing skipped agents with reasons;
      - "No runs yet";
      - 20 recent runs with status.
    - Tests: `EvalDashboardView.test.tsx`; extend `app-shell/helpers.test.ts` only if needed.
    - Skills: frontend-ui-architecture, next-best-practices, react-testing-library. Depends on: 13. Track: client.

18. **Agent eval detail `/eval/agents/[id]`.**
    - REQ-29, REQ-30, REQ-46, REQ-50–REQ-55, REQ-57–REQ-60, REQ-72. Design D3, D4 (without Promote).
    - `app/eval/agents/[id]/page.tsx` (thin; `range` and `cursor` in the URL) + `_components/AgentEvalDetail/` with `_components/{RegressionBanner, TrendChart, RunsTable, CompareModal}`:
      - agent switcher and range 7/30/90 (default 30);
      - "Run eval" with the trials and case-count confirmation, disabled while running, showing "k/N cases" and "Connection lost — retrying";
      - KPI tiles with sparklines;
      - `TrendChart` built on `vendor/ui/charts/LineChart` with one point per finished run, a tooltip (model, agent version, dataset version, skill versions, cost, trials), dataset-change markers and the warning;
      - `RunsTable` with the AC-50 columns, checkbox selection, Compare enabled only for exactly 2 finished runs, and paging via `next_cursor`;
      - `CompareModal` with metric and cost tiles (old → new, delta), a config table with changed values highlighted, the dataset warning, and the prompt diff via `CompareModal/helpers.ts` `lineDiff(old, new)` (pure LCS, plain text).
    - Tests: component tests + `lineDiff` unit.
    - Skills: frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library. Depends on: 13. Track: client.

19. **Messages.**
    - REQ-46, REQ-58, all client strings.
    - Rewrite `client/messages/en/eval.json`: replace "Citation"/"Citation accuracy"/"Traces" with "Grounding pass rate"/"cases passed", and add keys used by steps 13–18. Add `agents.json` `editor.tabs.evals` and the `prReview.json` action strings. Remove keys for out-of-scope features (Run case).
    - Tests: covered by the component tests that load the JSON.
    - Skills: frontend-ui-architecture. Depends on: 13–18 (done alongside them). Track: client.

20. **Sensitivity test (manual) and wrap-up.**
    - REQ-70.
    - The main session, after `/sdd-run` and with a real key:
      1. `pnpm db:migrate && pnpm db:seed`;
      2. baseline run on Security Reviewer;
      3. a changed prompt via `PUT /agents/:id`, then a run;
      4. a deliberately bad prompt (e.g. "only report style issues"), then a run;
      5. record the three runs' recall, precision, grounding pass rate, cases passed and cost in the PR body;
      6. restore the prompt.
    - Then append new, non-duplicate entries to `server/INSIGHTS.md` / `client/INSIGHTS.md` (final contract shape; drift resolved only for `eval.ts`).
    - Depends on: all. Track: none (main session, outside packages).

## Parallel tracks

| Track | Steps | Boundaries (globs it may change) | Wave | Depends on |
|---|---|---|---|---|
| contract | 1 | `server/src/vendor/shared/**`, `client/src/vendor/shared/**`, `server/test/contracts.test.ts` | 0 | — |
| server | 2–11 | `server/src/db/schema/eval.ts`, `server/src/db/schema.ts`, `server/src/db/rows.ts`, `server/src/db/migrations/**` (generated only), `server/src/db/seed.ts`, `server/src/db/seed-evals.ts`, `server/src/modules/eval/**`, `server/src/modules/index.ts`, `server/src/app.ts`, `server/package.json`, `server/test/eval*.ts`, `server/test/seed-evals*.ts` | 1 | contract |
| client | 12–19 | `client/src/lib/hooks/eval.ts`, `client/src/lib/hooks/eval.test.ts`, `client/src/lib/hooks/index.ts`, `client/src/lib/eval-metrics.ts`, `client/src/lib/eval-metrics.test.ts`, `client/src/components/eval-case-editor/**`, `client/src/components/eval-metrics/**`, `client/src/app/eval/**`, `client/src/app/agents/[id]/page.tsx`, `client/src/app/agents/[id]/_components/AgentEditor/**`, `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingCard/**` (+ the parent that renders FindingCard, only if `agent_id` must be passed), `client/src/vendor/ui/nav.ts`, `client/messages/en/{eval,agents,prReview}.json` | 1 | contract |

- No `Track: main` step: no dependency is installed.
- Server and client meet only through `contracts/eval.ts` and the API table above.
- `mcp` and `core` are untouched.
- Outside the tracks (main session at the end): step 20, `server/INSIGHTS.md`, `client/INSIGHTS.md`; `specs/README.md` is already modified on the branch.

## Agent handoffs
Run `/sdd-run plan=specs/2026-12-09-eval-pipeline.plan.md` in a new chat.

## Verification
- `sh .claude/scripts/checks.sh --changed`. It covers server and client typecheck, unit and `.it` tests, `contracts-sync` and `boundaries`.
- `cd server && pnpm verify:l06`. Run it once with Docker and once with `DOCKER_HOST` pointing nowhere; the `.it` part must skip, not fail.
- `cd server && pnpm db:migrate && pnpm db:seed`, then `GET /agents/<security>/eval-cases` returns ≥8 confirmed cases.
- `cd client && pnpm dev`: open `/eval`, `/eval/agents/<id>` and `/agents/<id>?tab=evals` in a real `next dev`. This checks runtime `@devdigest/shared` imports (client INSIGHTS).
- REQ-70: the manual procedure in step 20; results go in the PR.

## Risks & constraints
- **Contract drift:** `knowledge.ts` and `eval-ci.ts` have drifted. The contract track must apply identical hunks to both copies, or `contracts-sync` fails. Unrelated drift (`AgentManifest`, `ConformanceInput.provider`) stays as it is.
- **Migration:** generated only. It drops and recreates columns of empty tables. Do not hand-edit it; apply it manually.
- **Docker false positive:** `dockerAvailable()` returns true under Rancher Desktop, so `verify:l06` can fail instead of skipping there. Use the INSIGHTS env workaround; the hermetic tests still cover AC-67's required checks.
- **Boundaries check on edited files:** `app.ts`, `seed.ts`, `FindingCard.tsx` and `AgentEditor.tsx` may carry old boundary violations that fail once edited. Keep the edits minimal and put new code in new files.
- **Background execution:** in-process, single-instance assumption, the same as `reapStaleRuns`. Runs left by a crash are reaped on boot (REQ-33).
- **Prompt drift:** `evalTaskLine` and `formatFrozenSkills` duplicate the product-review wording and format so that eval does not import `modules/reviews`. If the review prompt changes, eval prompts drift. This is noted in a code comment and an INSIGHTS entry.
- **Real keys in tests:** `.it` tests run with empty HOME and keys (`checks.sh` does this). Never call real providers in tests.
- **Polling:** 2 s polling across several open views relies on REQ-80. Any other GET still counts against the global 120/min.

## Open questions
None blocking. Design decisions taken inside the accepted scope:
- **Preview when the diff is too large:** the preview returns 200 with `too_large: true` for the full PR diff (AC-11 "flag the preview"). The 422 `case_diff_too_large` is reserved for saves, and for a preview whose `scope=file` still exceeds the cap. This reconciles AC-11 with the spec's module-interactions error list.
- **Extra endpoint:** `GET /pulls/:id/eval-case-links` is added so the card can show "Eval case exists" before any click (AC-08). It is eval-owned and read-only.
