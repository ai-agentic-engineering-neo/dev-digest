# Spec: Eval Pipeline — regression set for a reviewer agent (server) | Spec ID: SPEC-04 | Status: implemented

Supersedes: the unscheduled draft [`M6-eval-dashboard.md`](M6-eval-dashboard.md) for agents — cases, suite
runs, run-all, dashboard, regression alert, compare and Promote (that file is left unchanged; its skill-suite
and cost-cap parts are not taken over).
Milestone: M6 · Related specs: [`../../client/specs/M6-eval-pipeline.md`](../../client/specs/M6-eval-pipeline.md)
Design: L06 mockups 1–6 (FindingCard action, Eval Dashboard, agent eval page, compare modal, AgentEditor
Evals tab, case editor); the server side has no UI of its own.

Written by the `spec-creator` agent (rules: [`.claude/agents/spec-creator.md`](../../.claude/agents/spec-creator.md)).
Status moves draft → approved (by the user, with no open clarification left) → implemented.

## Problem and why

A user who changes an agent's system prompt, model or linked skills cannot tell whether the agent now
finds more real issues or flags more noise. Accept/dismiss decisions on findings already exist
(`findings.accepted_at` / `dismissed_at`, `server/src/db/schema/reviews.ts:57`) and the tables
`eval_cases` / `eval_runs` exist (`server/src/db/schema/eval.ts`), but no code reads or writes them.
L06 asks for a frozen regression set, a mechanical score, a comparison of two configurations, and a
sensitivity check against a real model.

## Goals / Non-goals

- Goal: cases from accepted (`must_find`) and dismissed (`must_not_flag` draft) findings, reviewed before
  saving; manual cases with a pasted diff; view, edit, confirm, delete.
- Goal: suite runs on a frozen snapshot of an agent's active cases; single-case runs; "run all agents".
- Goal: per run — recall, precision, grounding pass rate, invalid citations, pass count, cost, model, agent
  version, config snapshot, dataset version; scoring in code (same file + overlapping lines), no LLM call.
- Goal: run history, run detail, per-agent eval summary (deltas, trend, regression alert), workspace
  dashboard (latest run + sparkline per agent), and Promote of a compared agent version.
- Goal: ≥ 8 seeded curated cases; `pnpm verify:l06` with no model call; `pnpm eval:sensitivity` that runs
  baseline → changed → deliberately bad prompt against the real model.
- Non-goal: skill evals (`owner_kind = 'skill'`, `evals/skills`); a pre-push gate hook; a cost cap;
  LLM-as-judge or any explanation-quality metric; repeated samples per case; running evals in CI or on a
  schedule.
- Non-goal: changing the grounding gate, score recomputation or the PR review run path. An eval run creates
  no `agent_runs`, `reviews` or `findings` rows.
- Non-goal: cleaning up cases of a deleted agent (they stay unreachable; `owner_id` has no FK).

## User stories

- US-1 As an agent author, I want to turn a finding I accepted or dismissed into an eval case, after
  reviewing what will be saved, so that the agent's real catches and mistakes become a regression set.
- US-2 As an author, I want to write a case by hand and view, edit, confirm or delete any case, so that the
  set covers what findings did not and labels stay right.
- US-3 As an author, I want to run the agent on a frozen set — all cases, one case, or every agent at once —
  so that results do not change while I edit cases.
- US-4 As an author, I want recall, precision, grounding pass rate and invalid citations computed without a
  model, so that the numbers are cheap and reproducible.
- US-5 As an author, I want history, trend, a regression alert and a compare of two runs with model, prompt
  version, dataset version and cost, and to promote the better version, so that a config change is a
  measured decision.
- US-6 As the course reviewer, I want ≥ 8 seeded cases, `pnpm verify:l06` green with no model call, and a
  real-model sensitivity run whose metrics move as expected.

## Definitions

- **Expectation**: `{ file, start_line, end_line, severity?, category?, title? }`; `end_line` defaults to
  `start_line`. A case holds 1–20 expectations.
- **Case kind**: `must_find` (each expectation must be found) or `must_not_flag` (no finding may overlap any
  expectation range). **Case status**: `draft` (excluded from suite runs) or `active`.
- **Run scope**: `suite` (all active cases of the agent), `case` (one case, draft allowed) or
  `sensitivity` (suite with a config override, written only by `pnpm eval:sensitivity`). Trend, regression
  alert, deltas and the dashboard's latest run read `suite` runs only.
- **Overlap**: same file path (exact string) and `max(a.start, b.start) ≤ min(a.end, b.end)`.
- **Prediction**: a finding that survived the grounding gate in the case's review.
- **TP**: a prediction overlapping a `must_find` expectation. **FP**: a prediction overlapping a
  `must_not_flag` range. **Unlabeled**: any other prediction.
- **Dataset version**: a deterministic short hash of the frozen cases' `(id, version)` pairs, sorted by id.

### Scoring limitations (recorded on purpose)

- Severity, category and title are stored and shown but do not affect a match: a finding about a different
  issue on an overlapping line counts as found.
- A finding on a nearby but non-overlapping line counts as missed; a wide range (up to the gate's 500-line
  span) can match many expectations.
- Unlabeled predictions do not lower precision: a case labels one finding, the rest of its diff is unknown.
  Precision is "precision on labelled lines", not overall noise.
- Paths must match exactly; a renamed file never matches.
- One sample per case: LLM nondeterminism can move a metric between two runs of an unchanged config.

## Acceptance criteria (EARS)

### Cases from findings

- AC-1 WHEN `POST /findings/:id/eval-case-draft` is called for an accepted finding, the eval API SHALL
  return an unsaved draft with kind `must_find`, status `active`, owner = the agent of the finding's review,
  one expectation copied from the finding (file, start/end line, severity, category, title), the input diff
  of that file from the PR, input meta = PR title and body, and `source_finding_id`, and SHALL write no row.
  Verify: it — seed PR, review and accepted finding; call; assert body; `eval_cases` count unchanged.
- AC-2 WHEN the same route is called for a dismissed finding, the eval API SHALL return the draft with kind
  `must_not_flag` and status `draft`.
  Verify: it — dismissed finding; assert kind and status.
- AC-3 IF the finding is neither accepted nor dismissed, THEN the eval API SHALL answer 409 `finding_not_triaged`.
  Verify: it — untriaged finding; assert 409 and code.
- AC-4 IF the finding's review has no agent, THEN the eval API SHALL answer 409 `finding_has_no_agent`.
  Verify: it — review with `agent_id` null; assert 409.
- AC-5 IF the PR's diff for the finding's file is not available, THEN the eval API SHALL answer 409 `diff_unavailable`.
  Verify: unit — service with a pulls port returning no files; assert the code.
- AC-6 IF a case with the same `source_finding_id` exists, THEN the eval API SHALL answer 409
  `eval_case_exists` with the existing case id in `error.details`.
  Verify: it — create a case, request the draft again; assert 409 and the id.

### Case CRUD (from a finding or by hand)

- AC-7 WHEN `POST /agents/:id/eval-cases` receives a valid case, the eval API SHALL store it with version 1
  and answer 201 with the stored case.
  Verify: it — post; assert 201, `version: 1`, row present.
- AC-8 WHEN a case is created whose `source_finding_id` points at a dismissed finding, the eval API SHALL
  store it with status `draft` whatever status the body carries.
  Verify: unit — service with fakes; body `status: active`; stored `draft`.
- AC-9 WHEN a case is created with no `source_finding_id`, the eval API SHALL store the diff, meta and kind
  from the body with status `active`.
  Verify: it — manual case with a pasted two-file diff; assert stored fields.
- AC-10 IF the case diff does not parse into at least one file with at least one hunk, THEN the eval API
  SHALL answer 422 `invalid_diff`.
  Verify: unit — domain validator on plain text; error code.
- AC-11 IF the case diff is longer than 100,000 characters, THEN the eval API SHALL answer 422 `case_diff_too_large`.
  Verify: unit — 100,001-char diff; error code.
- AC-12 IF an expectation's file is not in the case diff, or its line range intersects no new-side line of
  that file's hunks, THEN the eval API SHALL answer 422 `expectation_not_in_diff` naming the expectation index.
  Verify: unit — validator on a one-hunk diff; line outside → error with index 0.
- AC-13 IF `expected_output` is empty, has more than 20 items, lacks `file` or `start_line`, or has
  `end_line < start_line`, THEN the eval API SHALL answer 422 `validation_error`.
  Verify: it — four bad bodies; 422 each.
- AC-14 WHEN `PATCH /eval-cases/:id` changes name, diff, meta, kind, expectations, notes or status, the eval
  API SHALL apply AC-10–AC-13 again, raise the case version by 1 and return the updated case.
  Verify: it — patch expectation; `version: 2` and the new value from `GET`.
- AC-15 WHEN `DELETE /eval-cases/:id` succeeds, the eval API SHALL remove the case while every past run still
  returns that case's frozen snapshot.
  Verify: it — run (fake LLM), delete case, `GET /eval-runs/:id`; case result still listed.
- AC-16 WHEN `GET /agents/:id/eval-cases` is called, the eval API SHALL return the agent's cases newest first,
  each with its latest result from any run scope (pass / fail / error, expected count, predicted count, run
  time, duration, cost), or `null` when never run.
  Verify: it — two cases, one run covering one; one result and one `null`.

### Runs

- AC-17 WHEN `POST /agents/:id/eval-runs` is accepted, the eval API SHALL answer 202 with a `suite` run in
  status `running` that stores the frozen active cases (id, version, name, kind, diff, meta, expectations),
  the dataset version, the agent version, and a config snapshot (provider, model, system prompt, strategy,
  effective skill ids and versions).
  Verify: it — fake LLM; 202 and the stored snapshot fields from `GET /eval-runs/:id`.
- AC-18 The eval API SHALL compute the same dataset version for the same case ids and versions, and a
  different one after any case is added, edited, confirmed or deleted.
  Verify: unit — domain hash over permuted input (equal) and one bumped version (different).
- AC-19 WHILE a run is in progress, the eval runner SHALL score every case of that run against its frozen
  copy, so that an edit or deletion of the case does not change that run's results.
  Verify: unit — service with a scripted fake LLM that waits on a promise; edit the case mid-run; release;
  the result used the original expectation.
- AC-20 The eval runner SHALL review each frozen case through reviewer-core with the snapshot's system
  prompt, model, strategy and skill bodies, the case diff and the case PR meta, and with no repo map,
  callers, project context, intent or memory section.
  Verify: unit — recording fake `LLMProvider`; system prompt equals the snapshot; no repo-map or
  project-context section in the user prompt.
- AC-21 WHEN every case has finished, the eval runner SHALL set the run to `done` with recall, precision,
  grounding pass rate, invalid citation count, unlabeled count, cases passed / scored / errored, total cost
  and duration.
  Verify: it — fake LLM with canned findings; stored metrics.
- AC-22 IF the agent has no active case, THEN `POST /agents/:id/eval-runs` SHALL answer 409 `no_eval_cases`.
  Verify: it — agent with only a draft case; 409.
- AC-23 IF the agent has more than 50 active cases, THEN `POST /agents/:id/eval-runs` SHALL answer 409
  `too_many_eval_cases`.
  Verify: unit — 51 fake cases; error, no LLM call.
- AC-24 IF a run of the same agent is `running`, THEN every run-starting route SHALL answer 409
  `eval_run_in_progress` for that agent.
  Verify: unit — fake store reporting a running run; error for suite and case start.
- AC-25 IF no API key is configured for the agent's provider, THEN every run-starting route SHALL answer 409
  `not_configured` for that agent and create no run.
  Verify: unit — LLM resolver throws `NotConfiguredError`; error and no stored run.
- AC-26 IF the review of one case fails, THEN the eval runner SHALL record that case as `error` with the
  reason, continue with the next case, and leave it out of every metric.
  Verify: unit — fake LLM throws on case 2 of 3; 2 scored, 1 errored, run `done`.
- AC-27 IF every case of a run fails, THEN the eval runner SHALL set the run to `failed`.
  Verify: unit — fake LLM always throws; `failed`.
- AC-28 WHEN the API starts, the eval API SHALL mark every run still `running` as `failed` with reason `interrupted`.
  Verify: it — insert a `running` run, build the app; `failed`.
- AC-29 WHEN `POST /eval-cases/:id/run` is called, the eval API SHALL answer 202 with a `case` run that
  freezes that one case (draft allowed) and the same snapshot fields as AC-17.
  Verify: it — draft case; 202; run detail has scope `case` and one case.
- AC-30 The eval API SHALL leave `case` and `sensitivity` runs out of the trend, the regression alert, the
  metric deltas and the dashboard's latest run, and SHALL list them in history with their scope.
  Verify: it — a suite run then a case run; per-agent summary uses the suite run; history lists both.
- AC-31 WHEN `POST /eval-runs/run-all` is called, the eval API SHALL start a `suite` run for each enabled
  agent with at least one active case and answer 202 with the started runs and the skipped agents with their
  reason (`no_eval_cases`, `eval_run_in_progress`, `not_configured`, `too_many_eval_cases`).
  Verify: unit — three fake agents (ok, no cases, running); one started, two skipped with reasons.

### Reads

- AC-32 WHEN `GET /agents/:id/eval-runs` is called, the eval API SHALL return at most 50 runs, newest first,
  each with scope, status, started time, model, agent version, dataset version, case count, metrics and cost.
  Verify: it — three runs; order and fields.
- AC-33 WHEN `GET /eval-runs/:id` is called, the eval API SHALL return the run summary, its config snapshot
  including the system prompt, and per case: the frozen name, kind and expectations, the predictions, the
  dropped findings with reasons, which expectations matched, pass / fail / error, and cost.
  Verify: it — fake-LLM run; detail shape.
- AC-34 WHEN `GET /evals/agents/:id?days=N` is called, the eval API SHALL return the latest `done` suite
  run's metrics, the change against the previous `done` suite run, one trend point per `done` suite run in
  the last N days (oldest first), the runs of that range, the active case count and the alert.
  Verify: it — three suite runs on different days, `days=30`; deltas and trend order.
- AC-35 IF `days` is not 7, 30 or 90, THEN the eval API SHALL answer 422 `validation_error`; when absent it SHALL use 30.
  Verify: it — `days=5` → 422; no param → 30-day window.
- AC-36 WHEN the latest `done` suite run has recall, precision or grounding pass rate at least 1 point lower
  than the previous `done` suite run, the eval API SHALL return an alert naming the metric, the drop in
  points and the agent version; otherwise the alert SHALL be `null`.
  Verify: unit — domain alert rule: 0.93 → 0.91 precision → alert "Precision dipped 2pts on v7"; 0.5pt drop → null.
- AC-37 WHEN `GET /evals/dashboard` is called, the eval API SHALL return one row per agent with at least one
  case (name, model, enabled flag, active case count, latest suite run summary or `null`, recall of the last
  10 `done` suite runs for a sparkline) and the 20 newest runs across agents.
  Verify: it — two agents, one without cases; one row with its sparkline values, recent list.
- AC-38 IF an eval route names an agent, case, run or version outside the workspace, THEN the eval API SHALL answer 404.
  Verify: it — unknown ids; 404.

### Promote

- AC-39 WHEN `POST /agents/:id/versions/:v/promote` is called for an existing version that is not the
  agent's current version, the agents API SHALL write a new agent version whose config equals version v's
  snapshot (provider, model, system prompt, output schema, strategy, CI gate, repo-intel flag, skill links,
  and context documents where the snapshot has them) and return the updated agent.
  Verify: it — agent at v3, promote v1; agent at v4 with v1's prompt and links; `agent_versions` has v4.
- AC-40 IF v is the agent's current version, THEN the agents API SHALL answer 409 `version_already_active`.
  Verify: it — promote current; 409.
- AC-41 WHEN a version is promoted, the eval API SHALL keep every existing run and case unchanged.
  Verify: it — counts and a run detail before and after promote are equal.

### Scoring (pure, in code)

- AC-42 The scorer SHALL count a `must_find` expectation as matched WHEN a prediction in the same case has
  the same file and an overlapping line range.
  Verify: unit — same file overlapping → matched; same file adjacent → not; other file same lines → not.
- AC-43 The scorer SHALL count a prediction overlapping a `must_not_flag` range as a false positive, which
  lowers precision.
  Verify: unit — set with precision 1.0; add one overlapping prediction in a `must_not_flag` case; < 1.0.
- AC-44 The scorer SHALL compute recall = matched `must_find` expectations / all `must_find` expectations,
  and precision = TP / (TP + FP), each `null` when its denominator is 0.
  Verify: unit — table of cases including both zero denominators.
- AC-45 The scorer SHALL compute grounding pass rate = predictions / (predictions + dropped findings) over
  scored cases and report the dropped count as invalid citations, the rate `null` when both are 0.
  Verify: unit — 3 kept, 1 dropped → 0.75 and 1.
- AC-46 The scorer SHALL pass a `must_find` case WHEN every expectation is matched, and a `must_not_flag`
  case WHEN no prediction overlaps any of its ranges.
  Verify: unit — one case of each kind, pass and fail.
- AC-47 The eval runner SHALL make exactly one review per scored case and no LLM call while scoring.
  Verify: unit — counting fake `LLMProvider` (single-pass) over 8 cases; 8 calls; the scorer takes no provider.

### Seed

- AC-48 WHEN `pnpm db:seed` runs, the seed SHALL create at least 8 active cases for the seeded Security
  Reviewer (at least 5 `must_find`, at least 3 `must_not_flag`), each passing AC-10–AC-12, and a second seed
  SHALL create none.
  Verify: it — seed twice; counts; every seeded case passes the validators.

### Sensitivity script (real model, not a test)

- AC-49 WHEN `pnpm eval:sensitivity` runs from `server/` with an OpenRouter key configured, the script SHALL
  run three `sensitivity` runs on the seeded Security Reviewer's active cases through the eval runner with
  real OpenRouter calls: `baseline` (the agent's current system prompt), `changed` (a fixed variant defined in
  the script) and `bad` (a fixed, deliberately bad prompt defined in the script), each stored with its label.
  Verify: manual — run with a key; three runs labelled `sensitivity:baseline|changed|bad` in history.
- AC-50 WHEN the three runs finish, the script SHALL print one row per config with recall, precision,
  grounding pass rate, invalid citations and cost.
  Verify: manual — output table has three rows and five metric columns.
- AC-51 WHEN at least one metric of `changed` differs from `baseline` and `bad` recall is lower than
  `baseline` recall, the script SHALL exit 0.
  Verify: manual — exit code 0 on a passing run.
- AC-52 IF `changed` equals `baseline` on every metric, or `bad` recall is not lower than `baseline` recall,
  THEN the script SHALL exit 1 and name the failed check.
  Verify: manual — the check logic is a pure function with a unit test (both failure cases) in `verify:l06`.
- AC-53 IF no OpenRouter key is configured, THEN the script SHALL exit 1 with "No OpenRouter key — add one in
  Settings → API keys" before any LLM call, and SHALL never print a key.
  Verify: manual — run without a key; message, exit 1.
- AC-54 The sensitivity script SHALL not be run by `pnpm verify:l06`, `pnpm test` or CI.
  Verify: manual — `verify:l06` paths and workflows do not reference it.

### Verification

- AC-55 The contract test SHALL fail WHEN any file under `server/src/vendor/shared` differs from its copy under
  `client/src/vendor/shared`.
  Verify: unit — read both trees from `server/`; identical file lists and bytes.
- AC-56 WHEN `pnpm verify:l06` runs from `server/`, it SHALL execute `vitest run` over the scoring,
  frozen-snapshot, run-orchestration, sensitivity-check-logic, contract-copy and eval integration tests and
  exit 0 with no network or model call.
  Verify: manual — run with no API key and no network; exit code 0.
- AC-57 WHERE Docker is available, the eval integration test SHALL apply all migrations and get 2xx from
  `GET /agents/:id/eval-cases` and `GET /evals/dashboard`; without Docker it SHALL be skipped.
  Verify: it — testcontainers, `describe.skip` without Docker (`test/integration.it.test.ts:11`).

## Edge cases

| Edge | Covered by |
|---|---|
| finding not triaged, no agent, diff missing, case already exists | AC-3–AC-6 |
| unparsable / oversized diff; expectation outside the diff; malformed expectations | AC-10–AC-13 |
| case edited or deleted during a run | AC-19, AC-15 |
| no active cases; > 50 cases; parallel run; no key | AC-22–AC-25 |
| one case / all cases fail; API restart mid-run | AC-26–AC-28 |
| run-all with mixed agents | AC-31 |
| single-case and sensitivity runs polluting trend | AC-30 |
| bad `days`; small metric dip | AC-35, AC-36 |
| promote the current version | AC-40 |
| zero denominators | AC-44, AC-45 |
| sensitivity without a key; real-model noise | AC-53, AC-52 |
| agent deleted | non-goal (cases orphaned; routes 404) |

## Non-functional

- Cost: one `reviewPullRequest` per case per run; with single-pass, a suite run on the seed costs 8 LLM
  calls, `eval:sensitivity` 24, run-all 8 × agents with cases. Scoring and every read route: 0 calls.
- Limits: ≤ 50 active cases per suite run; diff ≤ 100,000 characters; ≤ 20 expectations per case; history
  ≤ 50 runs; dashboard ≤ 20 recent runs and 10 sparkline points per agent; `days` ∈ {7, 30, 90}.
- Reliability: cases of one run go one after another; runs of different agents may overlap; no database
  transaction is held across an LLM call; run cost = sum of known case costs, `null` when none is known
  (rule of the PR total cost, `server/INSIGHTS.md` 2026-11-22).
- Security: the config snapshot holds no API key; expectations are never sent to the model; the sensitivity
  script reads the key only through the existing secrets adapter and prints none.

## Inputs (provenance)

- Finding file, lines, severity, category, title, accept/dismiss state — `[reused: M1 findings, accept/dismiss]`.
- Case diff and PR meta — `[deterministic: PR files stored by the pulls module]` or user-pasted, frozen per run.
- Agent config, versions, promote — `[reused: agents module, agent_versions]`; skills — `[reused: M2 SkillsService.effectiveSkills]`.
- Predictions, dropped findings, cost — `[new: 1 LLM call per case per run]` through `[reused: reviewer-core reviewPullRequest + grounding gate]`.
- Metrics, pass/fail, dataset version, deltas, trend, alert — `[deterministic: code]`.

## Untrusted inputs

- Case diff, PR title and PR body (copied from a PR or pasted by the user) reach the model only through
  reviewer-core's prompt assembly, fenced with `wrapUntrusted`; the grounding gate runs unchanged.
- Case name, notes and expectations are user text; stored and returned, never put in a prompt.

## Module interactions

- New module `src/modules/eval/` (onion layout); reads findings/reviews/PR files through the reviews and
  pulls modules' ports, agent config and versions through the agents module, skills through
  `SkillsService`, and calls `reviewPullRequest` with an LLM resolver from the container. Promote lives in
  the agents module (it writes `agents` / `agent_versions`).
- Routes: `POST /findings/:id/eval-case-draft`; `GET|POST /agents/:id/eval-cases`;
  `PATCH|DELETE /eval-cases/:id`; `POST /eval-cases/:id/run`; `POST|GET /agents/:id/eval-runs`;
  `POST /eval-runs/run-all`; `GET /eval-runs/:id`; `GET /evals/agents/:id?days=`; `GET /evals/dashboard`;
  `POST /agents/:id/versions/:v/promote`.
- Scripts in `server/package.json`: `verify:l06` (`vitest run <paths>`), `eval:sensitivity` (tsx script on
  the container, dev DB, real key).
- Tables: `eval_cases` gains kind, status, version, `source_finding_id`, created/updated time; recommended:
  `eval_runs` becomes the run record (scope, label, status, snapshot, metrics) and a new `eval_run_results`
  holds per-case results with the frozen case copy. The planner picks the migration shape; adding and
  dropping columns in one migration triggers the interactive rename prompt (`server/INSIGHTS.md` 2026-11-28).
- Contracts (both `@devdigest/shared` copies): the unused `EvalCase`, `EvalCaseInput`, `EvalRunRecord`,
  `EvalRun`, `EvalTrendPoint`, `EvalDashboard` may be reshaped; new shapes for expectation, case kind/status,
  case draft, run scope, run summary/detail, run-all result, per-agent summary and dashboard row.

```mermaid
sequenceDiagram
  participant C as client
  participant E as eval module
  participant A as agents/skills
  participant R as reviewer-core
  participant L as LLMProvider
  C->>E: POST /agents/:id/eval-runs
  E->>A: config + version + effective skills
  E->>E: freeze active cases, dataset version, store run (running)
  E-->>C: 202 run
  loop each frozen case
    E->>R: reviewPullRequest(snapshot, case diff, meta)
    R->>L: 1 call (single-pass)
    R-->>E: kept + dropped findings, cost
    E->>E: score in code, store case result
  end
  E->>E: aggregate metrics, status done
  C->>E: GET /eval-runs/:id (poll)
```

## Design review

| Item | Decision | AC |
|---|---|---|
| Case input = the finding's file diff only | accepted (user, 2026-12-13) | AC-1 |
| Accepted → active `must_find`; dismissed → `draft` `must_not_flag`, reviewed before save | accepted | AC-1, AC-2, AC-8 |
| Match on file + overlap only | accepted | AC-42 |
| Precision on labelled lines; unlabeled reported | accepted | AC-43, AC-44 |
| Eval prompt omits repo map, callers, project context, intent, memory | accepted | AC-20 |
| Async run, one per agent, restart → `failed` | accepted | AC-17, AC-24, AC-28 |
| Dataset version = hash of ids + versions | accepted | AC-18 |
| Tables `eval_runs` + `eval_run_results` | accepted | Module interactions |
| Sensitivity: real OpenRouter script, outside `verify:l06` | accepted (user change) | AC-49–AC-54 |
| No cuts: run-all, single-case run, manual case, alert, trend, Promote | accepted (user change) | AC-9, AC-29–AC-31, AC-34–AC-41 |
| Promote = new version equal to vN (history stays append-only) | accepted by user | AC-39 |
| Single-case and sensitivity runs excluded from trend/alert/deltas | accepted by user | AC-30 |
| Alert threshold 1pt on recall / precision / grounding | accepted by user | AC-36 |

## Traceability

| AC | User story | Source | Verify |
|---|---|---|---|
| AC-1–AC-6 | US-1 | homework step 2; mockup 1; `findings` schema | it / unit |
| AC-7, AC-8 | US-1 | homework "draft the user confirms" | it / unit |
| AC-9–AC-14 | US-2 | user change (manual case, editable diff); mockup 6; `reviewer-core/src/grounding.ts` | it / unit |
| AC-15, AC-16 | US-2 | mockup 5 case list; mockup 6 last-run status | it |
| AC-17, AC-18 | US-3, US-5 | homework step 3; acceptance "stores dataset version, config, model" | it / unit |
| AC-19 | US-3 | verify:l06 "frozen snapshot" | unit |
| AC-20, AC-21 | US-3, US-4 | interview decision; homework metrics | unit / it |
| AC-22–AC-28 | US-3 | edge cases; `server/INSIGHTS.md` 2026-11-29 (no key) | unit / it |
| AC-29, AC-30 | US-3 | mockup 6 "Run case"; user change | it |
| AC-31 | US-3 | mockup 2 "Run all agents"; user change | unit |
| AC-32, AC-33 | US-5 | homework "run history"; mockup 4 | it |
| AC-34–AC-36 | US-5 | mockup 3 (cards, trend, range, banner) | it / unit |
| AC-37 | US-5 | mockup 2; homework step 6 | it |
| AC-38 | US-5 | workspace scoping | it |
| AC-39–AC-41 | US-5 | mockup 4 Promote; user change | it |
| AC-42–AC-47 | US-4 | homework step 4; verify:l06 scoring tests | unit |
| AC-48 | US-6 | acceptance "≥ 8 curated cases" | it |
| AC-49–AC-54 | US-6 | homework step 7; user change (real LLM) | manual / unit |
| AC-55–AC-57 | US-6 | verify:l06; `server/INSIGHTS.md` 2026-11-21 | unit / manual / it |

## [NEEDS CLARIFICATION]

- none.

## Changelog

- 2026-12-13 — created (draft), from the L06 homework and mockups 1–6; supersedes parts of `M6-eval-dashboard.md`.
- 2026-12-13 — user review: decisions 1–6 and 9 accepted; sensitivity moved to a real-model script
  `pnpm eval:sensitivity` outside `verify:l06`; every mockup element moved into scope (manual case, editable
  diff, single-case run, run-all, per-agent summary with trend and alert, sparklines, Promote).
- 2026-12-13 — implemented (PR #27): all ACs verified by plan-verifier; server AC-49…53 by a manual `pnpm eval:sensitivity` run (real model PASS, no-key path exits 1).
