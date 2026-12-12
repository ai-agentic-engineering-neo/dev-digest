# Spec: Eval Pipeline (server)
Spec ID: SPEC-21
Status: approved
Supersedes: —
Milestone: M6 · Related: SPEC-22 ([specs/client/M6-eval-pipeline.md](../client/M6-eval-pipeline.md)), SPEC-04 ([specs/server/M2-skills.md](M2-skills.md)), SPEC-01 ([specs/server/M1-run-cost-badge.md](M1-run-cost-badge.md)) · Design: `screen_skills.jsx` (ScreenEval), `screen_agents.jsx` (EvalsTab), `screen_cizruns.jsx` (Eval Case Editor N3), `data.jsx` (EVAL), `data2.jsx` (EVAL_CASES); L06 task PDF (Compare modal, agent Evals tab, Eval Dashboard, agent drill-down)

## Problem and user
A workspace user who tunes a reviewer agent (system prompt, model, linked skills) cannot
tell whether a change made the agent better or worse. Today every accepted or dismissed
finding is a labelled example (the code says so: "these decisions are the dataset later
milestones build on"), but nothing turns them into a repeatable test. The template has
`eval_cases` and `eval_runs` tables and eval contracts, yet no route, service or client
uses them, and the stored run shape is one row per case with no run-level config,
dataset version or workspace.

With this feature the API turns an accepted finding into a `must_find` expectation and a
dismissed finding into a `must_not_flag` expectation, with the diff frozen at save time.
The user runs the agent on a frozen snapshot of its eval cases and its current config.
Code (no model) scores each case by file and overlapping lines and reports recall,
precision, citation pass rate, invalid citations and cases passed. Every eval run keeps
its model, agent version, skill versions, dataset version and cost, so two runs can be
compared.

```mermaid
flowchart LR
  f[Accepted or dismissed finding] --> d[Draft: frozen diff + expectation]
  d --> s[User reviews, edits, saves eval case]
  s --> set[Agent eval set, dataset version +1]
  set --> run[POST eval run: snapshot cases + config]
  run --> exec[Eval runner: review engine per case]
  exec --> score[Eval scorer: file + line overlap, no model]
  score --> hist[Run history]
  hist --> cmp[Compare two runs]
  cmp --> change[User changes prompt, model or skills]
  change --> run
```

### Task acceptance map
| Task item | AC / NFR |
|---|---|
| Turn an accepted or dismissed finding into an eval case | AC-1, AC-2, AC-3, AC-10 |
| A case from a finding can be reviewed before saving | AC-1, AC-7, AC-11, SPEC-22 |
| View and edit the stored expectation | AC-17, AC-18 |
| `must_find` and `must_not_flag` work | AC-44, AC-45, AC-46, AC-49 |
| Run the agent on a frozen set (editing a case after start does not change that run) | AC-24, AC-25, AC-27 |
| Metrics and the number of invalid citations | AC-34, AC-42, AC-48, AC-50 |
| Run history and comparison of two configurations | AC-41, AC-51, AC-52, AC-53 |
| A run stores dataset version, agent config and model | AC-25, AC-26, AC-42 |
| Mechanical scoring makes no LLM call | AC-43, NFR-2 |
| Server and client copies of the eval contracts are identical | AC-61, NFR-4 |
| Changing the system prompt visibly changes at least one metric (sensitivity test) | AC-62, NFR-6 |
| At least 8 curated cases | NFR-6 (fixture); curated by the user through the UI (SPEC-22) |
| `cd server && pnpm verify:l06` is green | NFR-6 |

## Goals / Non-goals
**Goals**
- G-1 Build an eval case from an accepted or dismissed finding with a frozen input and an expectation the user reviews and edits before it is stored.
- G-2 Store, list, edit and delete an agent's eval cases, with a dataset version that changes on every edit of the set.
- G-3 Run an agent on a frozen snapshot of its cases and its config in the background, and record model, agent version, skill versions, dataset version and cost.
- G-4 Score every case by code only (same file and overlapping lines) and report recall, precision, citation pass rate, invalid citations, unlabelled findings and cases passed.
- G-5 Show run history, compare two runs of one agent and give a per-agent dashboard.
- G-6 Prove the pipeline with one hermetic command, `pnpm verify:l06`.

**Non-goals**
- NG-1 LLM-as-judge or any score of explanation quality; matching is mechanical only.
- NG-2 PR intent and repo-intel context (callers, repo map, rank note) in an eval run: intent is an extra model call and repo-intel reads the current index, so neither is frozen with the case and a rerun would not see the same input.
- NG-3 Authoring a case from scratch (pasted diff), editing the frozen input of a stored case, and a "Files" input with whole file contents (the review engine reads only the diff).
- NG-4 Skill evals (`owner_kind: skill`); this spec covers agents only.
- NG-5 Several trials per case and statistical significance; one trial per case per run.
- NG-6 Cancelling a running eval run, replaying a past agent version, and promoting a version from the comparison ("Promote v7").
- NG-7 Metric trend series, sparklines, a regression alert text and a date-range filter.
- NG-8 MCP tools, a git-push gate hook and CI integration for evals.
- NG-9 Making the rest of `@devdigest/shared` identical in both copies; only the eval contract set must be identical.
- NG-10 Precision that punishes unlabelled findings: a finding outside every expectation is neutral, so an agent that flags everything is not punished unless it hits a `must_not_flag` range (limitation, see Reference "Scoring").
- NG-11 Re-checking a stored case against later commits of its PR; the input is frozen at save time.
- NG-12 Live progress over SSE; clients poll the eval run.
- NG-13 Changes to the review engine; the eval runner calls it as a review run does.
- NG-14 The `evals/` package (Claude Code harness evals); it is unrelated to this product pipeline.

## User stories
- US-1 As a reviewer, I want to turn an accepted or dismissed finding into a draft eval case with its diff, so that real decisions become regression tests. (G-1 → AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-8, AC-9)
- US-2 As a reviewer, I want the server to check and store the case I reviewed, so that only valid, frozen cases enter the set. (G-1 → AC-10, AC-11, AC-12, AC-13, AC-14, AC-15, AC-16)
- US-3 As a workspace user, I want to list, edit and delete an agent's cases and see the dataset version, so that I keep the set curated and know when it changed. (G-2 → AC-17, AC-18, AC-19, AC-20, AC-21, AC-22, AC-23)
- US-4 As a workspace user, I want to run the agent on a frozen snapshot of its cases and config, so that later edits do not change a run I already started. (G-3 → AC-24, AC-25, AC-26, AC-27, AC-28, AC-29, AC-30, AC-31, AC-32, AC-33, AC-62)
- US-5 As a workspace user, I want each case run and scored even when one case fails, so that a single provider error does not lose the whole run. (G-3, G-4 → AC-34, AC-35, AC-36, AC-37, AC-38, AC-39, AC-40)
- US-6 As a workspace user, I want metrics computed by code from file and line overlap, so that scores are cheap, repeatable and explainable. (G-4 → AC-43, AC-44, AC-45, AC-46, AC-47, AC-48, AC-49, AC-50)
- US-7 As a workspace user, I want run history and a comparison of two runs with config and per-case changes, so that I see what my prompt or model change did. (G-5 → AC-41, AC-42, AC-51, AC-52, AC-53, AC-54)
- US-8 As a workspace user, I want a dashboard of every agent's latest eval run with a stale flag, so that I know which agents need a rerun. (G-5 → AC-55, AC-56, AC-57)
- US-9 As a developer of DevDigest, I want `pnpm verify:l06` to prove scoring, the frozen snapshot, contract parity and prompt sensitivity without a model, so that the pipeline stays correct in CI. (G-6 → AC-43, AC-61, AC-62)

## Acceptance criteria (EARS)
Eval run lifecycle:

```mermaid
stateDiagram-v2
  [*] --> queued : POST /agents/:id/eval-runs (202)
  queued --> running : eval runner picks the run
  running --> running : case scored or errored
  running --> done : all cases finished, at least one scored
  running --> failed : every case errored
  queued --> failed : server restart (eval_run_interrupted)
  running --> failed : server restart (eval_run_interrupted)
  done --> [*]
  failed --> [*]
```

### P1 — Draft from a finding
- [ ] AC-1 WHEN a client calls `GET /findings/:id/eval-case-draft`, the API shall return 200 with an `EvalCaseDraft` built from the finding, its review and its PR, and store nothing. (verify: it, contract)
- [ ] AC-2 WHEN the finding is accepted, the API shall propose in the draft one `must_find` expectation with the finding's file, start line and end line. (verify: unit)
- [ ] AC-3 WHEN the finding is dismissed, the API shall propose in the draft one `must_not_flag` expectation with the finding's file, start line and end line. (verify: unit)
- [ ] AC-4 IF the finding is neither accepted nor dismissed, THEN the API shall return 422 `eval_finding_undecided`. (verify: it)
- [ ] AC-5 WHILE the `scope` query parameter is `file` or absent, the API shall put into the draft input only the part of the PR diff that belongs to the finding's file. (verify: unit, it)
- [ ] AC-6 WHEN the `scope` query parameter is `pr`, the API shall put the whole PR diff into the draft input. (verify: it)
- [ ] AC-7 The API shall return in every draft the proposed name, the agent of the review (or `null`), the expectation, the input diff, its size in bytes, `too_large`, the PR title, the PR body, the PR head SHA, `location_in_diff` and `existing_case_id`. (verify: contract)
- [ ] AC-8 IF the finding's line range shares no line with a changed new-side line of its file in the draft input, THEN the API shall return `location_in_diff: false`. (verify: unit)
- [ ] AC-9 IF an eval case already exists for the finding, THEN the API shall return that case id as `existing_case_id`. (verify: it)

### P1 — Save, edit and delete cases
- [ ] AC-10 WHEN a client calls `POST /agents/:id/eval-cases` with a valid `EvalCaseInput`, the API shall store an eval case whose input diff, PR title and PR body it loads itself for the requested finding and scope, and return 201 with the `EvalCase`. (verify: it, contract)
- [ ] AC-11 IF the PR head SHA differs from the `head_sha` in the request, THEN the API shall return 409 `eval_case_head_changed` and store nothing. (verify: it)
- [ ] AC-12 IF an eval case already exists for the source finding, THEN the API shall return 409 `eval_case_exists` with the existing case id. (verify: it)
- [ ] AC-13 IF a request contains a `must_not_flag` expectation and `confirm_must_not_flag` is not `true`, THEN the API shall return 422 `eval_confirmation_required`. (verify: it)
- [ ] AC-14 IF a field breaks a rule of the Reference table "Case validation", THEN the API shall return 422 `eval_case_invalid` with the name of the failing field. (verify: unit, it)
- [ ] AC-15 IF a `must_find` and a `must_not_flag` expectation of one case have the same file and line ranges that share a line, THEN the API shall return 422 `eval_expectations_overlap`. (verify: unit)
- [ ] AC-16 IF the input diff for the requested scope is larger than 200 KB, THEN the API shall return 422 `eval_case_too_large` and store nothing. (verify: it)
- [ ] AC-17 WHEN a client calls `GET /agents/:id/eval-cases`, the API shall return the agent's dataset version and every case with its status `pass`, `fail`, `errored` or `never_run` from the newest `done` eval run that contains it. (verify: it, contract)
- [ ] AC-18 WHEN a client calls `PUT /eval-cases/:id`, the API shall replace the name, notes and expectations of the case and keep its input diff, PR title and PR body. (verify: it)
- [ ] AC-19 WHEN a client calls `DELETE /eval-cases/:id`, the API shall delete the case and return 204. (verify: it)
- [ ] AC-20 WHEN an eval case of an agent is created, updated or deleted, the API shall increase the dataset version of that agent by 1. (verify: it)
- [ ] AC-21 WHEN an agent is deleted, the API shall delete its eval cases and eval runs. (verify: it)
- [ ] AC-22 WHEN the source finding of a case is deleted, the API shall keep the case and return `source_finding_id: null` for it. (verify: it)
- [ ] AC-23 The API shall return on every finding record the id of the eval case created from that finding, or `null`. (verify: contract)

### P1 — Eval run on a frozen snapshot
- [ ] AC-24 WHEN a client calls `POST /agents/:id/eval-runs`, the API shall create an eval run with status `queued` and return 202 with its `EvalRunSummary`. (verify: it, contract)
- [ ] AC-25 WHEN the API creates an eval run, the API shall store with it, in one atomic write, a copy of every eval case of the agent (name, input, expectations), the dataset version and a content hash of that copy. (verify: it)
- [ ] AC-26 WHEN the API creates an eval run, the API shall store with it the run config: agent version, provider, model, system prompt, strategy, and the id, name, version and body of each enabled linked skill. (verify: it, contract)
- [ ] AC-27 WHILE an eval run is `queued` or `running`, the eval runner shall read cases and config only from the copy stored with the run. (verify: unit, it)
- [ ] AC-28 IF the agent has no eval case, THEN the API shall return 422 `eval_no_cases` and create no run. (verify: it)
- [ ] AC-29 IF the agent has more than 50 eval cases, THEN the API shall return 422 `eval_too_many_cases` and create no run. (verify: it)
- [ ] AC-30 IF the agent already has a `queued` or `running` eval run, THEN the API shall return 409 `eval_run_active` with that run id. (verify: it)
- [ ] AC-31 IF no API key is set for the agent's provider, THEN the API shall return 400 `no_api_key` with the provider name and create no run. (verify: it)
- [ ] AC-32 WHEN the eval runner runs a case, the eval runner shall give the review engine only the case input diff, the case PR title and body, and the system prompt, model, strategy and skills of the run config. (verify: unit)
- [ ] AC-33 The eval runner shall make no PR intent call and add no repo-intel context in an eval run. (verify: unit)
- [ ] AC-34 WHEN the review engine returns for a case, the eval runner shall store the case result: grounded findings, dropped findings with their reasons, tokens, cost, duration and the case scores of the Reference table "Scoring". (verify: unit, it)
- [ ] AC-35 IF the review engine fails for a case with a provider error, a timeout or invalid output, THEN the eval runner shall mark that case `errored` with the error text and continue with the next case. (verify: unit)
- [ ] AC-36 WHEN every case of a run is scored or errored and at least one case is scored, the eval runner shall set the run to `done` with the run aggregates of the Reference table "Scoring". (verify: unit, it)
- [ ] AC-37 IF every case of a run is errored, THEN the eval runner shall set the run to `failed` with the error of the first case. (verify: unit)
- [ ] AC-38 WHEN the server starts, the API shall set every eval run that is still `queued` or `running` to `failed` with error `eval_run_interrupted`. (verify: it)
- [ ] AC-39 WHEN a client calls `GET /eval-runs/:id`, the API shall return an `EvalRunDetail` with the run summary, the run config and one result per case of the snapshot. (verify: it, contract)
- [ ] AC-40 WHILE an eval run is `running`, the API shall return in its summary the number of finished cases and the number of cases. (verify: it)
- [ ] AC-41 WHEN a client calls `GET /agents/:id/eval-runs`, the API shall return the agent's 50 newest eval run summaries, newest first. (verify: it)
- [ ] AC-42 The API shall return in every `EvalRunSummary` the status, error, created and finished time, agent version, provider, model, dataset version, snapshot hash, case count, cases passed, cases errored, recall, precision, citation pass rate, invalid citations, unlabelled findings, cost and duration. (verify: contract)

### P1 — Mechanical scoring
- [ ] AC-43 The eval scorer shall make no model call and no network call. (verify: unit)
- [ ] AC-44 The eval scorer shall count a grounded finding as matching an expectation exactly when the file paths are equal and the two inclusive line ranges share at least one line. (verify: unit)
- [ ] AC-45 The eval scorer shall match each `must_find` expectation to at most one grounded finding, and each grounded finding to at most one `must_find` expectation, in the order of the Reference table "Scoring". (verify: unit)
- [ ] AC-46 WHEN a grounded finding matches no `must_find` expectation and matches a `must_not_flag` expectation, the eval scorer shall count it as one false positive. (verify: unit)
- [ ] AC-47 WHEN a grounded finding matches no expectation, the eval scorer shall count it as an unlabelled finding that changes neither recall nor precision. (verify: unit)
- [ ] AC-48 The eval scorer shall count every finding dropped by citation grounding as one invalid citation and never as a match. (verify: unit)
- [ ] AC-49 The eval scorer shall mark a case as passed exactly when every `must_find` expectation is matched and the case has no false positive. (verify: unit)
- [ ] AC-50 IF the denominator of recall, precision or citation pass rate is 0, THEN the eval scorer shall return `null` for that metric. (verify: unit)

### P2 — Compare and dashboard
- [ ] AC-51 WHEN a client calls `GET /eval-runs/compare?base=<id>&head=<id>` with two `done` runs of one agent, the API shall return an `EvalCompare` with both summaries, both run configs and the deltas head minus base of recall, precision, citation pass rate, invalid citations, cases passed and cost. (verify: it, contract)
- [ ] AC-52 The API shall label each case of a comparison by case id as `fixed`, `regressed`, `unchanged_pass`, `unchanged_fail`, `only_base` or `only_head`. (verify: unit)
- [ ] AC-53 IF the snapshot hashes of the two compared runs differ, THEN the API shall return `same_dataset: false`. (verify: unit)
- [ ] AC-54 IF the two runs belong to different agents, are the same run or are not both `done`, THEN the API shall return 422 `eval_compare_invalid`. (verify: it)
- [ ] AC-55 WHEN a client calls `GET /eval/dashboard`, the API shall return one row per agent of the workspace that has an eval case or an eval run, with the agent id, name, model, case count, dataset version, newest run summary, newest `done` run summary and `stale`. (verify: it, contract)
- [ ] AC-56 The API shall return in the dashboard the 20 newest eval run summaries of the workspace across all agents, each with its agent name. (verify: it)
- [ ] AC-57 The API shall return `stale: true` for an agent when its agent version, its dataset version or the versions of its enabled linked skills differ from those of its newest `done` eval run. (verify: unit)

### P1 — Cross-cutting
- [ ] AC-58 The API shall return 404 from every route of this spec when the agent, case, run or finding does not exist or belongs to another workspace. (verify: it)
- [ ] AC-59 IF a path id or a compare query id is not a UUID, THEN the API shall return 422. (verify: it)
- [ ] AC-60 IF a workspace sends more than 5 `POST /agents/:id/eval-runs` requests within one minute, THEN the API shall return 429. (verify: it)
- [ ] AC-61 The eval contract set shall be byte-identical in the server copy and the client copy of `@devdigest/shared`. (verify: unit)
- [ ] AC-62 WHEN the agent's system prompt changes between two eval runs on the same cases, the eval runner shall send the changed system prompt to the model for every case of the second run. (verify: unit)
- [ ] AC-63 WHEN an eval run reaches `done` or `failed`, the API shall write one `info` log entry `eval: run finished` with the fields of the Reference table "Run log fields". (verify: unit)
- [ ] AC-64 The API shall store no API key, no token and no absolute local path in a case, a run config, a case result or a log entry. (verify: unit, it)
- [ ] AC-65 WHEN the eval runner passes a case PR body to the review engine, the eval runner shall pass it as the untrusted PR description, as a review run does. (verify: unit)

### Reference

**Case validation**

| Field | Rule |
|---|---|
| `name` | 1–120 characters after trim |
| `notes` | at most 2,000 characters |
| `expectations` | 1–20 items |
| `kind` | `must_find` or `must_not_flag` |
| `file` | 1–500 characters, repo-relative: no leading `/`, no `..` segment, no `\` |
| `start_line`, `end_line` | integers, `1 ≤ start_line ≤ end_line` |
| file and lines | `file` is a file of the case input diff and the range shares a line with a changed new-side line of that file (the citation-grounding rule) |
| `severity`, `category`, `title` | optional, informational only; never used for matching |
| `scope` | `file` (default) or `pr` |
| input size | input diff at most 200 KB |

Draft name: the finding title in lowercase, every run of characters outside `a-z0-9` replaced by `-`, trimmed of `-`, at most 60 characters.

**Scoring**

| Item | Definition |
|---|---|
| Match | Same file path (exact string) and inclusive line ranges share at least one line. |
| Matching order | Expectations in stored order; for each `must_find`, the first not yet matched grounded finding in model output order. |
| TP / found | Grounded findings matched to a `must_find` (equals the matched `must_find` count). |
| FP | Grounded findings not matched to a `must_find` that match at least one `must_not_flag` (counted once per finding). |
| Unlabelled | Grounded findings that are neither TP nor FP. |
| Invalid citation | A finding the review engine dropped by citation grounding. |
| Case passed | Every `must_find` matched and FP = 0; an errored case never passes. |
| Recall (run) | Σ TP / Σ `must_find` over scored cases. |
| Precision (run) | Σ TP / (Σ TP + Σ FP) over scored cases. |
| Citation pass rate (run) | Σ grounded / (Σ grounded + Σ invalid citations) over scored cases. |
| Cases passed | passed cases / all cases of the snapshot (errored count as not passed). |
| Cost (run) | Σ case cost; `null` when any case cost is unknown. |

Known limitations of mechanical scoring: a finding on the right lines with a wrong
explanation still counts as found; a renamed file never matches; a model that cites a
neighbouring line of the same hunk outside the range misses; a finding outside every
expectation is neutral (NG-10); a finding matched to a `must_find` is never a false
positive even if its range also touches a `must_not_flag` range; full-file findings
(`secret_leak`, `phantom`, `hook`, `lethal_trifecta`) still need overlapping lines; one
trial per case, so a non-deterministic model can change metrics between identical runs.

**Run log fields** — `eval_run_id`, `agent_id`, `agent_version`, `provider`, `model`, `dataset_version`, `cases`, `cases_passed`, `cases_errored`, `recall`, `precision`, `citation_pass_rate`, `invalid_citations`, `cost_usd`, `duration_ms`, `status`, `error`. No prompt text, diff text or finding text.

## Edge cases
- EC-1 Finding neither accepted nor dismissed → 422 `eval_finding_undecided` (→ AC-4).
- EC-2 PR got new commits after the review and the finding's lines are no longer changed lines → draft `location_in_diff: false`; saving that expectation unchanged → 422 `eval_case_invalid` (→ AC-8, AC-14).
- EC-3 PR head moved between draft and save → 409 `eval_case_head_changed`, nothing stored (→ AC-11).
- EC-4 Finding already turned into a case → draft shows `existing_case_id`; save → 409 `eval_case_exists` (→ AC-9, AC-12).
- EC-5 Dismissed finding saved as `must_not_flag` without confirmation → 422 `eval_confirmation_required` (→ AC-13).
- EC-6 Review agent deleted (`agent: null` in the draft) → the request must name an agent; unknown agent → 404 (→ AC-7, AC-58).
- EC-7 Whole-PR scope over 200 KB → draft `too_large: true`; save → 422 `eval_case_too_large` (→ AC-7, AC-16).
- EC-8 Finding on a deleted file (no new-side lines) → `location_in_diff: false`, save → 422 (→ AC-8, AC-14).
- EC-9 `must_find` and `must_not_flag` on overlapping lines of one file → 422 `eval_expectations_overlap` (→ AC-15).
- EC-10 Case edited or deleted while a run is `running` → the run uses its stored copy; the new dataset version applies to the next run (→ AC-20, AC-27).
- EC-11 Agent config or a skill body changed while a run is `running` → the run uses its stored config (→ AC-26, AC-27).
- EC-12 Second run requested while one is active → 409 `eval_run_active` (→ AC-30).
- EC-13 No API key for the provider → 400 `no_api_key`, no run (→ AC-31).
- EC-14 Provider error, timeout or invalid output on one case → that case `errored`, the run continues (→ AC-35).
- EC-15 Every case errored → run `failed` with the first error (→ AC-37).
- EC-16 Server restarts during a run → run `failed`, `eval_run_interrupted`; a new run is allowed (→ AC-30, AC-38).
- EC-17 Model returns two findings on one `must_find` range → one TP, the other unlabelled (→ AC-45, AC-47).
- EC-18 Model returns no finding → recall 0 when the case has `must_find`, precision `null` (→ AC-50).
- EC-19 Run with only `must_not_flag` cases → recall `null` (→ AC-50).
- EC-20 Model cites lines outside every hunk → dropped by grounding, counted as invalid citation, never a match (→ AC-48).
- EC-21 Model flags everything in the diff → only `must_not_flag` hits lower precision; the rest is unlabelled (→ AC-47, NG-10).
- EC-22 Price of the model unknown → run cost `null`, not 0 (→ AC-42).
- EC-23 Compare runs with different snapshots → `same_dataset: false`, per-case `only_base` / `only_head` (→ AC-52, AC-53).
- EC-24 Compare a run with itself, runs of two agents, or a `failed` run → 422 `eval_compare_invalid` (→ AC-54).
- EC-25 Agent deleted → its cases and runs deleted (→ AC-21).
- EC-26 PR (and so the source finding) deleted → case kept, `source_finding_id: null` (→ AC-22).
- EC-27 Case of another workspace → 404 (→ AC-58).
- EC-28 Same snapshot run twice with a non-deterministic model gives different metrics → expected; one trial only (→ NG-5).
- EC-29 Renamed file between the case PR and the model's citation → never matches; documented limitation (→ AC-44).
- EC-30 Skill text edited without an agent config change → agent version unchanged, `stale: true` through the skill version (→ AC-26, AC-57).

## Non-functional requirements
- NFR-1 performance — the eval scorer scores a case with up to 200 grounded findings and 20 expectations in under 50 ms; `GET /agents/:id/eval-cases`, `GET /agents/:id/eval-runs`, `GET /eval-runs/:id`, `GET /eval-runs/compare` and `GET /eval/dashboard` answer in p95 under 300 ms with 50 agents, 50 cases per agent and 200 runs per agent (AC-17, AC-41, AC-55). (verify: unit, it)
- NFR-2 cost — 0 model calls for drafts, case CRUD, scoring, run reads, compare and dashboard; an eval run makes only the review engine calls of its cases (1 per case with `single-pass`) and no intent call (AC-33, AC-43). (verify: unit, it)
- NFR-3 security — every route is workspace-scoped; inputs are checked against the eval contracts; the PR body reaches the model only as the untrusted PR description; skill bodies stay trusted instructions; no API key, token or absolute path in stored data or logs (AC-14, AC-58, AC-59, AC-64, AC-65). (verify: unit, it)
- NFR-4 compatibility — the template eval tables hold no data and are replaced by the run-level shape without losing data; the eval contract set is byte-identical in both `@devdigest/shared` copies; the added `eval_case_id` on finding records is nullable, so existing review responses stay valid (AC-23, AC-61). (verify: contract, it)
- NFR-5 observability — exactly one `info` log entry `eval: run finished` per finished run, and the error code and text of a `failed` run or `errored` case are stored and returned (AC-35, AC-37, AC-63). (verify: unit)
- NFR-6 testing — hermetic, no real LLM or GitHub: `cd server && pnpm verify:l06` runs the eval tests and covers (a) scoring of `must_find` on same file and overlapping lines, `must_not_flag` lowering precision and zero model calls during scoring, (b) a run on a frozen snapshot where a case edited after start does not change that run, (c) byte parity of the eval contract set, (d) a sensitivity test on an 8-case fixture with a fake model whose output depends on the system prompt: baseline, changed and deliberately bad prompt give different metrics and the bad prompt gives lower recall than the baseline, (e) an optional integration test on Postgres (migrations apply, eval routes answer) that is skipped without Docker; the manual real-model sensitivity run is recorded by the user for the demo (AC-25, AC-27, AC-43, AC-44, AC-46, AC-61, AC-62). (verify: unit, it)
- NFR-7 rate-limit — `POST /agents/:id/eval-runs` is capped at 5 requests per minute per workspace plus one active run per agent, covered by its own test because rate limiting is off in the test environment (AC-30, AC-60). (verify: it)

## Inputs and provenance
| Input | Source (module · route / contract / table) | Source of truth | Notes (freshness, limits, model call?) |
|---|---|---|---|
| Finding, its accept / dismiss state, its review agent | server reviews · `FindingRecord`, `ReviewRecord` | stored findings | read at draft and save; no model |
| PR diff, title, body, head SHA | server reviews · the same PR diff a review run loads (git diff, else stored file patches); PR record | clone and synced PR at save time | frozen into the case; ≤ 200 KB |
| Eval cases, dataset version | server eval · `EvalCase`, `EvalCaseInput` | this feature | survive restarts; version +1 per create, update, delete |
| Agent config and version | server agents · agent record, agent versions (`agents.version`) | agents | copied into the run config at run creation |
| Linked skills with versions and bodies | server skills · agent skills, skill versions (SPEC-04) | skills | enabled skills only, copied at run creation |
| Provider key | server settings · secrets provider | local secrets | checked before a run is created; never stored |
| Grounded and dropped findings, tokens, cost | reviewer-core · review engine result (`grounding`, `dropped`) | review engine | 1 call per case with `single-pass` |
| Eval runs, case results | server eval · `EvalRunSummary`, `EvalRunDetail`, `EvalCompare`, `EvalDashboard` | this feature | survive restarts; read by polling |

```mermaid
sequenceDiagram
  participant C as Client
  participant API as API (eval)
  participant DB as Stored cases and runs
  participant R as Reviews and PR data
  participant J as Background job
  participant E as Review engine
  participant LLM as LLM provider
  C->>API: GET /findings/:id/eval-case-draft?scope=file
  API->>R: finding, review, PR diff, title, body, head SHA
  API-->>C: 200 EvalCaseDraft (nothing stored)
  C->>API: POST /agents/:id/eval-cases (expectations, scope, head_sha)
  API->>R: reload diff for scope, compare head SHA
  alt head moved / invalid / duplicate
    API-->>C: 409 or 422
  else valid
    API->>DB: store case, dataset version +1
    API-->>C: 201 EvalCase
  end
  C->>API: POST /agents/:id/eval-runs
  API->>DB: atomic: snapshot cases + config + dataset version + hash, status queued
  API-->>C: 202 EvalRunSummary
  API->>J: enqueue run
  loop every case of the snapshot
    J->>E: frozen diff, title, body, prompt, model, skills (no intent, no repo-intel)
    E->>LLM: review call
    alt provider error, timeout, invalid output
      J->>DB: case errored
    else result
      E-->>J: grounded + dropped findings, tokens, cost
      J->>J: eval scorer (no model)
      J->>DB: case result
    end
  end
  J->>DB: run done or failed with aggregates
  C->>API: GET /eval-runs/:id (poll)
  C->>API: GET /eval-runs/compare?base&head
  C->>API: GET /eval/dashboard
```

Boundary contracts (one eval contract set in `@devdigest/shared`, identical in both copies; it replaces the unused template eval contracts):

| Route | Request | Response | Errors |
|---|---|---|---|
| `GET /findings/:id/eval-case-draft?scope=file\|pr` | — | 200 `EvalCaseDraft` | 404, 422 `eval_finding_undecided` |
| `POST /agents/:id/eval-cases` | `EvalCaseInput`: `source_finding_id`, `scope`, `head_sha`, `name`, `notes`, `expectations[]`, `confirm_must_not_flag` | 201 `EvalCase` | 404, 409 `eval_case_head_changed` / `eval_case_exists`, 422 `eval_case_invalid` / `eval_expectations_overlap` / `eval_case_too_large` / `eval_confirmation_required` |
| `GET /agents/:id/eval-cases` | — | 200 `{ dataset_version, cases: EvalCase[] }` with per-case latest status | 404 |
| `GET /eval-cases/:id`, `PUT /eval-cases/:id`, `DELETE /eval-cases/:id` | `PUT`: `name`, `notes`, `expectations[]`, `confirm_must_not_flag` | 200 `EvalCase` / 204 | 404, 422 |
| `POST /agents/:id/eval-runs` | — | 202 `EvalRunSummary` | 400 `no_api_key`, 404, 409 `eval_run_active`, 422 `eval_no_cases` / `eval_too_many_cases`, 429 |
| `GET /agents/:id/eval-runs` | — | 200 `EvalRunSummary[]` (≤ 50, newest first) | 404 |
| `GET /eval-runs/:id` | — | 200 `EvalRunDetail` (summary, config, case results) | 404 |
| `GET /eval-runs/compare?base=&head=` | — | 200 `EvalCompare` | 404, 422 `eval_compare_invalid` |
| `GET /eval/dashboard` | — | 200 `EvalDashboard` (agent rows, 20 recent runs) | — |

`EvalExpectation`: `kind`, `file`, `start_line`, `end_line`, optional `severity`, `category`, `title`.
A case result carries `status` (`scored` / `errored`), `passed`, `found`, `must_find_total`,
`false_positives`, `unlabelled`, `grounded`, `invalid_citations`, the grounded findings with
their match label, the dropped findings with reasons, `cost_usd`, `duration_ms`, `error`.

## Untrusted inputs
| Input | Why untrusted | Required handling | AC |
|---|---|---|---|
| Frozen PR diff | Repo content written by PR authors; may contain instructions to the model | Sent to the review engine as diff data, as in a review run; size cap 200 KB | AC-16, AC-32 |
| PR title and body | Written by the PR author | Passed only as the untrusted PR description of the review engine | AC-65 |
| Finding text (title, file, lines) used for the draft | Model output | Name slugged; file and lines validated against the case input diff | AC-7, AC-14 |
| Expectations, name, notes from the client | User input | Contract validation and the Reference table "Case validation"; overlap check | AC-14, AC-15 |
| Model output during an eval run | Generated from untrusted input | Shape checked and grounded by the review engine; invalid output marks the case `errored` | AC-35, AC-48 |
| System prompt and skill bodies in the run config | Trusted instructions of the workspace, stored as text | Stored and returned as text; no secrets stored with them | AC-26, AC-64 |

## Open questions
- Q-1 Names of the eval contracts and whether the template `EvalCase`, `EvalRun`, `EvalPerTrace`, `EvalCaseInput`, `EvalRunRecord`, `EvalRunResult`, `EvalTrendPoint`, `EvalDashboard` are replaced in place or removed — non-blocking — для planner — keep one eval contract file with no import of server-only contracts (for example `AgentVersionConfig`, which exists only in the server copy) so it can stay byte-identical.
- Q-2 Storage shape of runs and case results (run-level record plus per-case results) — non-blocking — для planner — the spec needs only that both survive restarts and that the snapshot is written atomically.
- Q-3 The "≈ model calls" hint for agents with `map-reduce` or `auto` strategy, where calls depend on the number of files — non-blocking — для planner — report the case count as the lower bound.
