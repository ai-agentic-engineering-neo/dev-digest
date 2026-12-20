# Spec: Multi-Agent Review — picker, multi-run, cross-agent grouping (server) | Spec ID: SPEC-05 | Status: implemented

Supersedes: none
Milestone: M7 · Related specs: [client/specs/M7-multi-agent-review.md](../../client/specs/M7-multi-agent-review.md)
Design: `DevDigest Design (standalone) (7).html`, section "Multi-Agent Review — N4" (artboards `ma-config`,
`ma-config-empty`, `ma-cols`, `ma-tabs`, `e-ma`) and six screenshots given with the request (Columns 4 and 2
agents, Tabs 4 and 2 agents, Configure run, Configure run with the PR list open).

Written by the `spec-creator` agent (rules: [`.claude/agents/spec-creator.md`](../../.claude/agents/spec-creator.md)).
Status moves draft → approved (by the user, with no open clarification left) → implemented.

## Problem and why

Today one "Run review" press starts one agent or every enabled agent, and the result is N unrelated
`agent_runs` rows: nothing records that they were one launch (`multi_agent_runs` exists in
`src/db/schema/runs.ts:51` and is never written, `INSIGHTS.md` 2026-11-29 Smart Diff entry), the agents run
one after another (`src/modules/reviews/run-executor.ts:192`), nothing compares what the agents said about the
same lines, and nothing tells the user what a launch will cost before it starts. M7 needs a launch entity,
parallel execution, a deterministic cross-agent comparison and a pre-run estimate, with the per-agent
attribution kept intact for the later Per-Agent Stats homework.

## Goals / Non-goals

- Goal: a chosen set of up to 8 agents runs on one PR as one **multi-run**, in parallel, stored and readable later.
- Goal: the findings of a multi-run are grouped by code location across agents, with each agent's verdict,
  including "did not flag", computed in code from stored findings.
- Goal: a pre-run time and cost estimate per agent, from past runs, with no model call.
- Non-goal: any change to `ci/` or `agent-runner/` (worktree A boundary); no worktree-based fan-out.
- Non-goal: the Compose Review drawer (curating findings before publishing a review).
- Non-goal: Per-Agent Stats, Memory ("Learn"), replying to the author; only the data stats will read stays attributable.
- Non-goal: grouping by "similar substance" beyond location (decided: location only), and any model-written
  "did not flag" reason.
- Non-goal: a history list of multi-runs per PR; a multi-run is opened by id or as the PR's latest.
- Non-goal: changing prompt assembly, the grounding gate or the score rule in `reviewer-core`.
- Non-goal: changing `POST /pulls/:id/review`; it keeps its `{agentId} | {all}` request.

## User stories

- US-1 As a reviewer, I want to launch a chosen set of agents on a PR as one run, in parallel, so that I can compare them.
- US-2 As a reviewer, I want to see, before launching, roughly how long and how much the run will cost.
- US-3 As a reviewer, I want findings that point at the same code grouped across agents with each agent's
  verdict, so that duplicates read as one spot and disagreements are visible.
- US-4 As a reviewer, I want to reopen a multi-run later (reload, new session) and see the same result.
- US-5 As the author of the later Per-Agent Stats, I want every finding still attributed to its agent and run.

## Acceptance criteria (EARS)

### Launch (US-1)

- AC-1 WHEN a client posts `POST /pulls/:id/multi-agent-runs` with a list of agent ids, the multi-run route
  SHALL answer with the new multi-run id and one run id per distinct requested agent before any agent finishes.
  Verify: it — fake LLM that blocks; POST returns 200 with `multi_agent_run_id` and N `run_id`s while every run is `running`.
- AC-2 WHEN a multi-run starts, the system SHALL create one `agent_runs` row, one trace and one review per
  agent through the existing review execution, exactly as a single-agent run does.
  Verify: it — after completion, `GET /pulls/:id/runs` lists each run id with `status = done` and `GET /runs/:id/trace` answers 200.
- AC-3 WHILE a launch has more than one agent queued, the review execution SHALL keep up to 4 agents' review
  calls in flight at once and start the next queued agent as soon as one ends.
  Verify: unit — LLM fake that resolves only when released, 6 agents; assert 4 calls started before any release, the 5th starts after one release.
- AC-4 IF one agent of a multi-run fails or is cancelled, THEN the system SHALL finish the other agents and
  report that agent's status and error in the multi-run.
  Verify: unit — fake LLM throws for agent 2 of 3; agents 1 and 3 are `done`, agent 2 is `failed` with its error.
- AC-5 IF the request names an agent id that is not in the workspace, THEN the multi-run route SHALL answer
  404 and create no multi-run row and no `agent_runs` row.
  Verify: it — count `multi_agent_runs` and `agent_runs` rows before and after.
- AC-6 IF the request has an empty agent list, more than 32 entries in the raw `agent_ids` array, more than 8
  distinct agent ids, or an entry that is not a UUID, THEN the multi-run route SHALL answer 422
  `validation_error` and create no rows.
  Verify: it — `app.inject` with `agent_ids: []`, with 9 distinct ids, with 33 entries, and with `"abc"`.
- AC-7 WHEN the request lists the same agent id twice, the system SHALL start that agent once.
  Verify: unit — two equal ids → one run id in the response.
- AC-8 IF a run for the same PR and agent is already `running`, THEN the multi-run SHALL include that run
  instead of starting a second one (the existing rule in `src/modules/reviews/service.ts:139`).
  Verify: it — start agent A alone, then a multi-run of A and B; the multi-run's A run id equals the first one.
- AC-9 The system SHALL accept a disabled agent in a multi-run request and run it, as the existing
  single-agent trigger does (`client/.../RunReviewDropdown.tsx`, "a specific agent can be run regardless of its enabled flag").
  Verify: unit — disabled agent in the list → it gets a run id.

### Read (US-4, US-5)

- AC-10 WHEN a client reads `GET /multi-agent-runs/:id`, the multi-run route SHALL return the PR (id, number,
  title), `ran_at`, and one column per agent in request order with run id, agent id, agent name, status
  (`running | done | failed | cancelled | deleted`), error, duration, cost, score, verdict, summary and its findings.
  Verify: it — seed a multi-run with three runs in a known order; assert column order and fields.
- AC-11 The multi-run read SHALL report total cost as the sum of the known costs of its `done` runs, and
  `null` when no run has a known cost (cost rule from `INSIGHTS.md` 2026-11-21 Codebase Patterns).
  Verify: unit — costs 0.06, null (failed), 0.05 → 0.11; all null → null.
- AC-12 The multi-run read SHALL report total duration as the longest duration among its ended runs
  (parallel wall time, as the design's `MetaRow` computes it), and `null` while no run has ended.
  Verify: unit — durations 8200, 7400, running → 8200.
- AC-13 IF the multi-run id is unknown or belongs to another workspace, THEN the multi-run route SHALL answer 404.
  Verify: it — id from workspace B read as workspace A → 404.
- AC-14 WHEN a client reads `GET /pulls/:id/multi-agent-runs/latest`, the system SHALL return the newest
  multi-run of that PR, and 404 when the PR has none.
  Verify: it — two multi-runs on one PR → the newer; a PR with none → 404.
- AC-15 IF an agent of a multi-run is deleted later, THEN the multi-run read SHALL still show that column
  with the agent name stored at launch.
  Verify: it — delete the agent, read the multi-run, assert the column and its name.
- AC-16 IF a run of a multi-run was deleted from the PR's run history, or the run is `done` but its review was
  deleted (`DELETE /reviews/:id`: the `agent_runs` row stays, the review and its findings are gone), THEN the
  multi-run read SHALL show that column with status `deleted`, the stored agent name and no findings, and
  that agent's take in every group SHALL be `deleted`, never `not_flagged`.
  Verify: it — `DELETE /runs/:id` for one column and `DELETE /reviews/:id` for another; read the multi-run;
  assert both columns are `deleted` and both agents' takes in every group are `deleted`.
- AC-17 The system SHALL keep every finding of a multi-run linked to its review, run and agent, so that a
  finding's agent can be found from the finding id alone.
  Verify: it — for each finding id in the read, its review's `run_id` and `agent_id` equal the column's.

### Cross-agent grouping (US-3)

- AC-18 The multi-run read SHALL put two findings of its `done` runs in the same location group WHEN they
  have the same file path and overlapping inclusive line ranges (the eval rule `overlaps`,
  `src/modules/eval/domain.ts:40`), and groups SHALL be transitive (A~B and B~C → one group).
  Verify: unit — ranges 10–12, 12–15, 20–20 in one file → two groups; same lines in another file → separate group.
- AC-19 Each location group SHALL carry one take per agent of the multi-run, in column order, and no take for
  an agent outside the run, with one of: `flagged` (the severity of that agent's most severe finding in the
  group and its finding ids), `not_flagged`, `failed`, `cancelled`, `running` or `deleted`.
  Verify: unit — 3 agents, one flagged, one done without a finding there, one failed → exactly 3 takes in that order and kind.
- AC-20 A `not_flagged` take SHALL carry no reason text.
  Verify: unit — the take has no note field set.
- AC-21 The system SHALL count a dismissed finding in its group as `flagged` and mark it dismissed in the take.
  Verify: unit — the only finding of agent A in a group is dismissed → A's take is `flagged` with that finding marked dismissed.
- AC-22 The system SHALL mark a location group as a conflict WHEN at least one `done` agent did not flag it,
  or the flagged agents' severities differ.
  Verify: unit — all flagged `warning` → not a conflict; `warning` + `critical` → conflict; one `not_flagged` → conflict.
- AC-23 The system SHALL title a group with the title of its most severe finding, ties broken by higher
  confidence, then by column order, and locate it at the group's file and smallest start line.
  Verify: unit — two findings with equal severity, confidences 0.8 and 0.9 → the 0.9 title.
- AC-24 The system SHALL order groups conflicts first, then by most severe finding (critical first), then file
  path, then line.
  Verify: unit — a non-conflict critical group and a conflict warning group → the conflict comes first.
- AC-25 The system SHALL compute the groups from stored findings at read time, with no model call.
  Verify: unit — the grouping service has no LLM port; it — reading twice gives equal groups.

### Pre-run estimate (US-2)

- AC-26 WHEN a client asks `GET /agents/estimates?agent_ids=…&pr_id=…` with `agent_ids` a comma-separated list
  of 1 to 50 UUIDs, the estimate route SHALL return per agent an estimated duration in ms, an estimated cost in
  USD, the basis (`this_pr`, `history` or `none`) and the number of runs it is based on, read from stored runs
  with no model call; a list outside 1–50 or a non-UUID entry SHALL answer 422.
  "Current model" in AC-27–AC-29 means `agent_runs.model` equals `agents.model`, ignoring the provider.
  Verify: it — one agent with a done run on the PR, one with only other PRs, one with none → three bases; 51 ids → 422.
- AC-27 WHERE the agent has a `done` run on this PR with its current model and a known duration and cost, the
  estimate SHALL be that latest run's duration and cost, with basis `this_pr`.
  Verify: it — two done runs on the PR (older 9.0 s, newer 8.2 s/$0.06) → 8200 ms, $0.06.
- AC-28 IF the agent has no such run on this PR, THEN the estimate SHALL be the median duration and median
  cost of its last 10 `done` local runs with its current model on any PR, with basis `history`; the median of
  an even count is the mean of the two middle values, and the duration is rounded to a whole millisecond.
  Verify: it — runs 7.0 s/$0.04, 8.0 s/$0.05, 9.0 s/$0.06 on other PRs → 8000 ms, $0.05, sample 3;
  unit — 7001 ms and 8000 ms → 7501 ms (7500.5 rounded).
- AC-29 IF the agent has no `done` run with its current model and a known duration and cost, THEN the
  estimate route SHALL return `null` duration and cost, basis `none` and sample 0.
  Verify: it — new agent, and an agent whose only runs used an older model → nulls.
- AC-30 The estimate SHALL ignore `failed`, `cancelled`, `running` and `ci` runs.
  Verify: unit — a failed run with cost null and a ci run do not change the result.
- AC-31 The estimate route SHALL return, per agent, the summary of that agent's latest review with
  `kind = 'review'` from a `done` run on this PR, or `null` when there is none.
  Verify: it — seeded review summary on PR #482 → returned; a newer `kind = 'summary'` review is ignored; other PR → null.

## Edge cases

- Agent with no history → AC-29. Agent model changed → AC-27–AC-29. Diff empty or diff load fails → every run
  fails with the existing message (`run-executor.ts:150`); the multi-run shows all columns `failed` (AC-4).
- Duplicate ids → AC-7. Already-running agent → AC-8; the same run can then belong to two multi-runs (the link
  table allows it). More than 8 agents → AC-6. More than 4 agents → queued (AC-3).
- Run deleted, or review deleted under a `done` run → AC-16. Agent deleted → AC-15. Other workspace → AC-13.
- A queued run cancelled before its turn (more than 4 agents) → skipped, never started, its cancel flag cleared
  (see Module interactions); it reads as `cancelled` (AC-10).
- One agent in a multi-run → groups have one take and are never conflicts (AC-22); the client hides the block.
- Server restart mid-run → the existing reaper marks the runs failed (`INSIGHTS.md` 2026-12-13); the multi-run
  then reads them as `failed` (AC-10).
- Route rate limit: the new launch route keeps the same per-route limit as `POST /pulls/:id/review`
  (10 requests/minute, `src/modules/reviews/routes.ts:57`); over it the client gets 429.

## Non-functional

- Cost: a multi-run of N agents makes N review model calls plus at most one intent call, the same as N
  single runs today; grouping and estimates add 0 model calls (AC-25, AC-26).
- Concurrency: at most 4 review calls in flight per launch (AC-3); at most 8 agents per multi-run (AC-6).
- Performance: target — the multi-run read answers within 300 ms for 8 agents × 50 findings on the dev
  database, checked by hand once on the dev database (no automated timing test); the estimate route reads at
  most 10 runs per agent.
- Reliability: a failing agent never fails the multi-run (AC-4); a failing estimate read does not block a
  launch (the client may launch with no estimate).
- Security: the request takes only agent ids; agent and PR are scoped by workspace (AC-5, AC-13).

## Inputs (provenance)

- Agent runs, reviews, findings, traces — `[reused: reviews module, M1 cost, SPEC-04 overlap rule]`.
- Parallel execution and failure isolation — `[reused: run-executor]`, with the new concurrency limit.
- Location groups and conflicts — `[deterministic: stored findings, file + line overlap]`.
- Estimates and the card summary — `[deterministic: agent_runs duration_ms, cost_usd; reviews.summary]`.
- No new LLM call.

## Untrusted inputs

Finding titles, rationales, suggestions and review summaries are model output derived from the PR diff
(untrusted). This feature compares paths and line numbers only, returns the texts as data, and sends none of
them to a prompt. No new outside text is read; `wrapUntrusted` and the grounding gate are unchanged.

## Module interactions

- Module: new `src/modules/multi-agent/`, which owns `multi_agent_runs` and a new link table (multi-run id,
  run id, agent id, position, agent name at launch). It starts runs and reads runs, reviews and findings through
  ports onto the reviews module, wired in the container; it writes no reviews-module table.
- Reviews module changes:
  - the concurrency limit of 4 in `executeRuns` (AC-3), which also applies to "Run all" from
    `POST /pulls/:id/review`;
  - `ReviewService` is built once in `platform/container.ts` and shared by the reviews and multi-agent
    modules, so the duplicate-run check (AC-8) stays serialized across both launch routes;
  - two new read methods on `ReviewRepository`: run history for estimates (AC-26–AC-30), and the latest
    `done` `kind = 'review'` summary per agent on a PR (AC-31);
  - a queued run cancelled before its turn is skipped (no model call) and its cancel flag cleared
    (INSIGHTS 2026-11-27: a path that ends a run must call `clearCancelled`).
- Routes: `POST /pulls/:id/multi-agent-runs` `{ agent_ids }` → `{ multi_agent_run_id, runs[] }`;
  `GET /multi-agent-runs/:id` → `MultiAgentRun`; `GET /pulls/:id/multi-agent-runs/latest` → `MultiAgentRun`;
  `GET /agents/estimates?agent_ids=…&pr_id=…` → `AgentEstimate[]`.
- Contracts: `MultiAgentRun`, `AgentColumn`, `Conflict`, `ConflictTake` already exist unused in
  `src/vendor/shared/contracts/observability.ts:22-86`; they change (`MultiAgentRun` gains `pr_title` and a
  nullable `total_duration_ms`; a column's `findings` are the existing `FindingRecord[]` from
  `contracts/review-api.ts`, and the unused `AgentColumnFinding` subset is dropped; column status adds
  `cancelled | deleted` and an `error`; takes have the AC-19 kinds, finding ids with a dismissed mark,
  a `conflict` flag on the group, no required note) in
  **both** `server/src/vendor/shared` and `client/src/vendor/shared` (identical today). New contracts
  `MultiAgentRunRequest`, `MultiAgentRunStarted` and `AgentEstimate` go in both copies too.
- Tables: `multi_agent_runs` (exists: id, workspace, pr, ran_at) and the new link table — one new migration
  through `pnpm db:generate`, and the table added to `src/db/schema.ts` (INSIGHTS 2026-12-13).
- No call into `reviewer-core` or `repo-intel` beyond what a review run already does.

```mermaid
sequenceDiagram
  participant C as Client
  participant M as multi-agent module
  participant R as reviews (ReviewService)
  participant DB as Postgres
  C->>M: POST /pulls/:id/multi-agent-runs {agent_ids}
  M->>R: start runs (port)
  R->>DB: agent_runs rows (running)
  R-->>M: run ids
  M->>DB: insert multi_agent_runs + link rows
  M-->>C: multi_agent_run_id + run ids
  R-)DB: per agent (≤4 at once): review, findings, trace, run done/failed
  C->>M: GET /multi-agent-runs/:id
  M->>R: runs, reviews, findings (port)
  M-->>C: columns + location groups
```

## Suggested phasing (for the planner)

One spec, two phases: (a) multi-run, concurrency, launch/read/latest routes and estimates (AC-1–AC-17,
AC-26–AC-31); (b) location groups and conflicts (AC-18–AC-25). Phase (b) builds on the read of phase (a).

## Design review

| # | Element | Gap or proposal | Decision |
|---|---|---|---|
| D1 | Meta row "fan-out via worktrees" | Worktrees are `agent-runner/`, out of scope | accepted: "parallel" (client AC-19) |
| D2 | "Where agents disagree" lists agents not in the run | Mock data | accepted: run's agents only (AC-19) |
| D3 | "did not flag" reason text | Nothing produces it | accepted: no reason (AC-20) |
| D4 | No running, failed, cancelled, deleted state | Added | accepted (AC-10, AC-16, AC-19) |
| D5 | Configure-run cards show this PR's past summary | Source | accepted: latest summary on this PR (AC-31) |
| D6 | Estimate numbers equal this PR's previous run | Basis | accepted: this PR first, else median of 10 (AC-27, AC-28) |

## Traceability

| AC | User story | Source | Verify |
|---|---|---|---|
| AC-1 | US-1 | request item 3; answer Q3 | it |
| AC-2 | US-1 | request item 2 (reuse) | it |
| AC-3 | US-1 | design "parallel fan-out"; `run-executor.ts:192`; answers Q1, Q7 | unit |
| AC-4 | US-1 | request item 2 (failure isolation) | unit |
| AC-5 | US-1 | edge case: unknown agent | it |
| AC-6 | US-1 | edge case: empty list; answer Q7 | it |
| AC-7 | US-1 | edge case: duplicates | unit |
| AC-8 | US-1 | `service.ts:139` | it |
| AC-9 | US-1 | `RunReviewDropdown.tsx` behaviour | unit |
| AC-10 | US-4 | design column header; D4 | it |
| AC-11 | US-4 | design meta row; INSIGHTS 2026-11-21 cost | unit |
| AC-12 | US-4 | design `MetaRow` | unit |
| AC-13 | US-4 | edge case: workspace | it |
| AC-14 | US-4 | answer Q8 | it |
| AC-15 | US-4 | answer Q9 | it |
| AC-16 | US-4 | answer Q9; amendment 1 (review deleted under a done run) | it |
| AC-17 | US-5 | request item 4 (attribution) | it |
| AC-18 | US-3 | request item 4; `eval/domain.ts:40`; answer Q4 | unit |
| AC-19 | US-3 | design takes; D2, D4 | unit |
| AC-20 | US-3 | D3; answer Q5 | unit |
| AC-21 | US-3 | answer Q11 | unit |
| AC-22 | US-3 | contract comment `observability.ts:61` | unit |
| AC-23 | US-3 | design group title | unit |
| AC-24 | US-3 | answer Q10 | unit |
| AC-25 | US-3 | request item 4 (code, no model) | unit, it |
| AC-26 | US-2 | request item 1 (estimate from past runs) | it |
| AC-27 | US-2 | answer Q6; D6 | it |
| AC-28 | US-2 | answer Q6 | it |
| AC-29 | US-2 | edge case: no history | it |
| AC-30 | US-2 | INSIGHTS 2026-11-21 (cost only on done runs) | unit |
| AC-31 | US-2 | D5; answer Q15 | it |

## [NEEDS CLARIFICATION]

- none

## Changelog

- 2026-12-20 — created (draft) from the L07 worktree-A request and the N4 design.
- 2026-12-20 — applied the user's answers (Q1–Q12): parallel with 4 in flight, max 8 agents, link table, new
  launch route, location-only grouping, no "did not flag" reason, estimate basis, latest-only read, deleted
  columns, conflicts-first order; markers removed; suggested phasing added.
- 2026-12-20 — approved by the user.
- 2026-12-20 — amendments decided by the user after the planner's requirements review (no AC renumbered;
- 2026-12-20 — implemented (plan `docs/plans/m7-multi-agent-review.md`); manual browser checks and the 300 ms read timing still open.
  status kept approved): AC-16 also covers a `done` run whose review was deleted (column and takes `deleted`,
  never `not_flagged`); contracts use `FindingRecord[]` for column findings, add `pr_title`, nullable
  `total_duration_ms`; reviews-module changes listed (shared `ReviewService` in the container, two repository
  reads, cancelled queued runs skipped and flag cleared); confirmed values: launch ids are UUIDs, raw array
  ≤ 32, ≤ 8 distinct, malformed → 422 (AC-6); estimate ids comma-separated, 1–50 UUIDs (AC-26); "current
  model" ignores provider; even-count median = mean of the middle two, ms rounded (AC-28); AC-31 summary from
  `kind = 'review'` only; 300 ms read is a manual one-off check.
