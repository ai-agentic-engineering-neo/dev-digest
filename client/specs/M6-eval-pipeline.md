# Spec: Eval Pipeline — regression set for a reviewer agent (client) | Spec ID: SPEC-04 | Status: implemented

Supersedes: the unscheduled draft [`M6-eval-dashboard.md`](M6-eval-dashboard.md) for agents — `/evals`,
`/evals/[agentId]`, compare with Promote, case list and editor (left unchanged; its skill Evals tab and
skill "Run on evals" parts are not taken over).
Milestone: M6 · Related specs: [`../../server/specs/M6-eval-pipeline.md`](../../server/specs/M6-eval-pipeline.md)
Design: L06 mockups — 1 FindingCard "Turn into eval case", 2 Eval Dashboard, 3 agent eval page,
4 compare modal, 5 AgentEditor Evals tab, 6 case editor.

Written by the `spec-creator` agent (rules: [`.claude/agents/spec-creator.md`](../../.claude/agents/spec-creator.md)).
Status moves draft → approved (by the user, with no open clarification left) → implemented.

## Problem and why

After an agent's prompt, model or skills change, the studio has no screen that turns past accept/dismiss
decisions into test cases, runs them, or shows whether the change helped. The agent editor has only Config,
Skills and Context tabs (`src/app/agents/[id]/constants.ts`), and the sidebar has no eval entry
(`src/vendor/ui/nav.ts`).

## Goals / Non-goals

- Goal: "Turn into eval case" on a triaged finding opens a prefilled case editor; the user reviews and saves.
- Goal: a case editor for new and existing cases — Diff / Files / PR meta tabs, editable diff, Finding
  skeleton, valid-JSON indicator, last-run status, Run on save, Run case.
- Goal: an **Evals** tab in the agent editor — metric cards, case list, New eval case, Run all evals, run
  history and Compare.
- Goal: `/evals/[agentId]` — regression banner, metric cards with deltas and sparklines, trend chart,
  range and agent selects, Run eval, runs table with Compare.
- Goal: a compare modal with metric deltas, prompt diff and **Promote**.
- Goal: an **Eval Dashboard** (`/evals`) — per-agent rows with sparklines, Run all agents, recent runs.
- Non-goal: skill evals and the skill Evals tab; a custom date range; scheduling or exporting evals.

## User stories

- US-1 As an agent author, I want to turn an accepted or dismissed finding into an eval case and review it
  before saving, so that only correct labels enter the regression set.
- US-2 As an author, I want to write, view, edit, confirm, delete and run single cases, so that the set
  covers what findings did not and labels stay right.
- US-3 As an author, I want to run all cases of an agent, or of every agent, and see recall, precision,
  grounding pass rate and invalid citations, so that I know how agents do now.
- US-4 As an author, I want history, trend, a regression alert and a side-by-side compare with the prompts,
  and to promote the better version, so that a config change is a measured decision.
- US-5 As an author, I want a dashboard of every agent's latest eval run, so that I see the state at a glance.

## Acceptance criteria (EARS)

### FindingCard → case editor

- AC-1 WHILE a finding is accepted or dismissed, the finding card SHALL show an enabled "Turn into eval case"
  button in its actions row.
  Verify: component — accepted finding; button enabled.
- AC-2 WHILE a finding is neither accepted nor dismissed, the finding card SHALL show the button disabled with
  the hint "Accept or dismiss first".
  Verify: component — untriaged finding; disabled, hint present.
- AC-3 WHEN the user clicks the button, the PR page SHALL request the case draft and open the case editor
  prefilled with it, without saving anything.
  Verify: component — `mockApi` draft route; editor shows name, diff, expectation; no POST to eval-cases.
- AC-4 IF the draft request answers 409 `eval_case_exists`, THEN the PR page SHALL show "Already an eval
  case" with a link to the agent's Evals tab.
  Verify: component — 409 reply; link to `/agents/<id>?tab=evals`.
- AC-5 IF the draft request answers another error, THEN the finding card SHALL show the server message inline
  and keep the button enabled.
  Verify: component — 409 `diff_unavailable`; message; button enabled.

### Case editor

- AC-6 The case editor SHALL show the name, a kind control (a MUST FIND / MUST NOT FLAG badge for a case from
  a finding, a selector for a manual case), input tabs Diff / Files / PR meta, notes, and the expected output
  as editable JSON.
  Verify: component — draft from a finding and a new manual case; elements present.
- AC-7 The Diff tab SHALL hold the case diff in an editable monospace text area.
  Verify: component — type into the diff; Save body carries the new diff.
- AC-8 The Files tab SHALL list each file of the current diff text with its added and removed line counts,
  updated as the diff changes.
  Verify: helpers unit — diff text → file list; component — edit diff, list updates.
- AC-9 The PR meta tab SHALL let the user edit the PR title and body sent with the case.
  Verify: component — edit title; Save body carries it.
- AC-10 WHILE the editor holds a `must_not_flag` case in status `draft`, the case editor SHALL show a "Draft —
  not used in runs until confirmed" notice and a "Save draft" button.
  Verify: component — dismissed draft; notice and label.
- AC-11 WHILE the expected output is valid JSON matching the expectation schema, the case editor SHALL show a
  "valid JSON" indicator; otherwise it SHALL show "Invalid JSON" or the schema error and disable Save.
  Verify: component — type `[{`; Save disabled; fix; enabled with "valid JSON".
- AC-12 WHEN the user clicks "Finding skeleton", the case editor SHALL append an expectation with the first
  file of the diff and the first new-side line of its first hunk, severity `WARNING` and empty category and title.
  Verify: helpers unit — diff → skeleton; component — click; JSON gains one item.
- AC-13 WHILE the diff has no file with a hunk, the case editor SHALL disable "Finding skeleton".
  Verify: component — empty diff; disabled.
- AC-14 IF Save answers 422 (`invalid_diff`, `case_diff_too_large`, `expectation_not_in_diff`,
  `validation_error`), THEN the case editor SHALL stay open and show the server message next to the field it names.
  Verify: component — 422 `expectation_not_in_diff`; open; message beside the expected output.
- AC-15 WHEN Save succeeds with "Run on save" off, the case editor SHALL close, show the toast "Eval case
  saved", and refresh the case list.
  Verify: component — success; toast; list refetched.
- AC-16 WHEN Save succeeds with "Run on save" on, the case editor SHALL stay open, start a single-case run and
  show its progress and result in the last-run block.
  Verify: component — toggle on; save; POST `/eval-cases/:id/run`; result shown after poll.
- AC-17 WHEN the user clicks "Run case" on a saved case with no unsaved edits, the case editor SHALL start a
  single-case run, show "Running…", and show the result when the run ends.
  Verify: component — fake timers; running then result.
- AC-18 WHILE the case is unsaved or has unsaved edits, the case editor SHALL disable "Run case" with the hint
  "Save first".
  Verify: component — edit name; disabled with hint.
- AC-19 The case editor SHALL show the case's last result (passed / failed / error / never run, expected N,
  got M, duration, cost) under the expected output.
  Verify: component — failed last result; text shown.

### Evals tab (agent editor)

- AC-20 The agent editor SHALL have an Evals tab reachable as `?tab=evals`, after Context.
  Verify: unit — `parseAgentTab("evals")`; component — tab button present.
- AC-21 WHEN the Evals tab opens, it SHALL show cards for recall, precision, grounding pass rate, invalid
  citations and cases passed (`17/20`) from the latest `done` suite run, each with its change against the
  previous one, and a "View full dashboard" link to `/evals/<agentId>`.
  Verify: component — mocked per-agent summary; values, `↑ 4pt`, link href.
- AC-22 IF a metric is `null` or no suite run exists, THEN the metric card SHALL show "—" and no delta.
  Verify: helpers unit — null → "—".
- AC-23 The Evals tab SHALL list the cases with name, kind badge, a Draft badge for drafts, "expected N
  finding(s), got M" or "never run", the first expectation's `SEVERITY · category` (or "assert not flagged"
  for MUST NOT FLAG), and run, edit and delete buttons whose accessible names include the case name; a name
  longer than the row is cut with an ellipsis and shown whole in `title`.
  Verify: component — one case of each kind and a draft; texts and `aria-label`s.
- AC-24 WHEN the user clicks "New eval case", the Evals tab SHALL open an empty case editor for a manual
  `must_find` case of this agent.
  Verify: component — click; editor with empty diff and kind selector at MUST FIND.
- AC-25 WHEN the user confirms a draft case, the Evals tab SHALL set it to active and remove its Draft badge.
  Verify: component — Confirm; PATCH `status: active`; badge gone after refetch.
- AC-26 WHEN the user deletes a case, the Evals tab SHALL ask for confirmation in a dialog before calling delete.
  Verify: component — delete; dialog; confirm → one DELETE.
- AC-27 WHEN the user clicks "Run all evals", the Evals tab SHALL start a suite run, disable the button with
  "Running…", and poll the run every 2 s until it is `done` or `failed`.
  Verify: component — fake timers; running then done; re-enabled; queries refreshed.
- AC-28 WHILE the agent has no active case, the Evals tab SHALL disable "Run all evals" with the hint "Add or
  confirm an eval case first".
  Verify: component — only drafts; disabled.
- AC-29 IF a run-starting request answers 409 (`not_configured`, `eval_run_in_progress`, `no_eval_cases`,
  `too_many_eval_cases`), THEN the screen that started it SHALL show the server message inline once, with no toast.
  Verify: component — 409 reply; one message; no toast.
- AC-30 The Evals tab SHALL show the runs table of AC-41–AC-42.
  Verify: component — runs rendered inside the tab.

### Per-agent eval page `/evals/[agentId]`

- AC-31 The agent eval page SHALL show an "All agents" link to `/evals`, the agent name, a model badge and
  "Regression harness · N runs on the M-case set".
  Verify: component — mocked summary; texts and link.
- AC-32 WHEN the user picks another agent in the agent select, the agent eval page SHALL navigate to that
  agent's `/evals/<id>`.
  Verify: component — select; router push.
- AC-33 WHEN the user picks 7, 30 or 90 days in the range select, the agent eval page SHALL reload the summary
  for that range and keep it in `?days=`; the default SHALL be 30.
  Verify: component — select 7; request carries `days=7`; URL has `?days=7`.
- AC-34 WHEN the user clicks "Run eval", the agent eval page SHALL start a suite run with the AC-27 behaviour.
  Verify: component — click; POST; Running…; refreshed on done.
- AC-35 WHILE the summary's alert is not `null`, the agent eval page SHALL show a warning banner with the alert
  text; otherwise no banner.
  Verify: component — alert and no-alert renders.
- AC-36 The agent eval page SHALL show cards for recall, precision and grounding pass rate with value, change
  against the previous suite run, and a sparkline of the range's trend points.
  Verify: component — three points; values, deltas, three sparklines.
- AC-37 The agent eval page SHALL show a metric trend chart with one line each for recall, precision and
  grounding over the range, and a text summary of first and last values for screen readers.
  Verify: component — chart present; summary text.
- AC-38 WHILE the range has fewer than 2 suite runs, the agent eval page SHALL show "Run the eval twice to see
  a trend" in place of the chart.
  Verify: component — one run; message.
- AC-39 WHILE the page loads, fails, or the agent has no case, the agent eval page SHALL show a skeleton, an
  error state with Retry, or "No eval cases yet" with a link to the agent's Evals tab.
  Verify: component — three renders.
- AC-40 The agent eval page SHALL show the runs table of AC-41–AC-42.
  Verify: component — runs rendered.

### Runs table and compare (shared by the Evals tab and the agent eval page)

- AC-41 The runs table SHALL list runs newest first with a checkbox labelled by version and date, started
  time, status, scope tag for case and sensitivity runs, model, agent version (`v7`), dataset version, recall,
  precision, grounding, invalid citations, pass `x/y` and cost.
  Verify: component — suite, case and sensitivity runs; row texts and labels.
- AC-42 WHEN exactly two `done` runs are checked, the runs table SHALL enable Compare; with any other count
  Compare SHALL stay disabled.
  Verify: component — 0, 1, 2, 3 checked.
- AC-43 WHEN Compare is clicked, the compare modal SHALL show the older run first and, for recall, precision,
  grounding pass rate, invalid citations and cost, `old → new` with the delta.
  Verify: component — two run details; values and order.
- AC-44 The compare modal SHALL mark each delta as better (green) or worse (red), where higher cost or more
  invalid citations is worse, and SHALL say "better" / "worse" in text.
  Verify: helpers unit — direction table; component — text present.
- AC-45 The compare modal SHALL show each run's model, agent version and dataset version, and a line diff of
  the two system prompts.
  Verify: component — prompts differing by one line; one added and one removed line.
- AC-46 IF the two runs have different dataset versions, THEN the compare modal SHALL show "Different case sets
  — metrics are not directly comparable".
  Verify: component — differing versions; warning.
- AC-47 The compare modal SHALL list the cases whose result changed between the runs (pass → fail, fail → pass).
  Verify: helpers unit — flipped cases; component — one shown.
- AC-48 WHILE the newer run has an agent version that is not the agent's current version, the compare modal
  SHALL show "Promote v<N>"; otherwise it SHALL hide it.
  Verify: component — newer v6 with current v7 → shown; newer v7 → hidden; sensitivity run → hidden.
- AC-49 WHEN the user clicks Promote and confirms in a dialog, the compare modal SHALL call promote once, show
  the toast "v<N> is now active (saved as v<M>)", and refresh the agent and eval queries.
  Verify: component — confirm; one POST `/agents/:id/versions/6/promote`; toast.
- AC-50 The compare modal SHALL trap focus while open and close on Escape and Close, returning focus to Compare.
  Verify: component — Escape closes; focus on Compare.

### Eval Dashboard `/evals`

- AC-51 The sidebar SHALL show an "Eval Dashboard" entry under Skills Lab linking to `/evals`.
  Verify: component — app shell; link; `aria-current` on `/evals`.
- AC-52 The Eval Dashboard SHALL show one row per agent with cases: name, model badge, last run (`vN · date ·
  x/y pass`, status) or "never run", a recall sparkline, and recall / precision / grounding.
  Verify: component — two rows from the mocked dashboard.
- AC-53 WHEN the user clicks an agent row, the Eval Dashboard SHALL open `/evals/<agentId>`.
  Verify: component — link href.
- AC-54 The Eval Dashboard SHALL list the 20 newest runs across agents with agent, date, `vN`, status badge
  (running / done / failed), the three metrics and pass `x/y`.
  Verify: component — running and failed runs; badges.
- AC-55 WHEN the user clicks "Run all agents", the Eval Dashboard SHALL start the runs, disable the button with
  "Running…", poll until every started run ends, and list each skipped agent with its reason.
  Verify: component — run-all reply with one started and one skipped; poll; skipped reason shown.
- AC-56 WHILE the dashboard loads, fails, or has no agent with cases, the Eval Dashboard SHALL show a skeleton,
  an error state with Retry, or "No eval cases yet — turn a finding into one".
  Verify: component — three renders.

## Edge cases

| Edge | Covered by |
|---|---|
| untriaged finding; case exists; draft fails | AC-2, AC-4, AC-5 |
| invalid JSON; empty diff; server 422 | AC-11, AC-13, AC-14 |
| run case with unsaved edits | AC-18 |
| never run; null metric; < 2 runs for a trend | AC-19, AC-22, AC-38 |
| only drafts; run in progress; no key | AC-28, AC-29 |
| compare across case sets; promote current version | AC-46, AC-48 |
| case / sensitivity runs in history | AC-41 |
| run-all with skipped agents | AC-55 |
| empty / loading / error pages | AC-39, AC-56 |
| very long case name | AC-23 |

## Non-functional

- Accessibility: icon buttons named with the case name (AC-23); run checkboxes labelled (AC-41);
  better/worse in text (AC-44); chart text summary (AC-37); modal focus trap (AC-50).
- Performance: polling every 2 s stops when the run ends or the view unmounts; one poll request in flight.
- Cost: the client causes LLM calls only through Run case, Run on save, Run all evals / Run eval and Run all
  agents (one call per case, server spec).

## Inputs (provenance)

- Finding triage state — `[reused: M1 accept/dismiss]`. Drafts, cases, runs, summaries, dashboard, promote —
  `[deterministic: eval and agents routes of the server spec]`. Deltas, better/worse, flipped cases, Files list,
  Finding skeleton — `[deterministic: client helpers]`. No LLM call from the client.

## Untrusted inputs

- The case diff, PR title and body shown in the editor are PR content: rendered as plain text in text areas
  and `<pre>`, never as HTML or Markdown. System prompts in the compare diff are plain text.

## Module interactions

- `src/app/repos/[repoId]/pulls/[number]/_components/FindingCard` (new action); agent editor
  (`src/app/agents/[id]`, new `evals` tab); new routes `src/app/evals/page.tsx` and
  `src/app/evals/[agentId]/page.tsx`. The case editor (PR page + agent editor) and the runs table with the
  compare modal (Evals tab + agent eval page) each have two unrelated-route consumers, so they live in
  `src/components/`.
- The prompt line diff reuses the M2 version diff (`src/app/skills/.../VersionDiffModal`), moved to
  `src/components/` for its second consumer (frontend-architecture rule).
- `@devdigest/ui`: `Sparkline`, `LineChart`, `MetricCard`, `Modal`, `Checkbox`, `Badge`, `ConfirmDialog`.
- Hooks: new `src/lib/hooks/evals.ts` (+ promote in the agents hooks), keys in `query-keys.ts`; mutations that
  render their own error set `meta: { errorUi: "inline" }` (`client/INSIGHTS.md` 2026-11-28).
- Strings: extend `messages/en/eval.json` (reusing `dashboard.*`, `caseEditor.*`); add the namespace to
  `src/test/render.tsx` if missing (`client/INSIGHTS.md` 2026-11-29); no `<…>` in messages (ICU).
- Sidebar: one entry in `src/vendor/ui/nav.ts` (vendored; the M5 Project Context entry is the precedent).
- Contracts: the server spec's eval shapes, identical in both `@devdigest/shared` copies.
- e2e: visible-text changes may touch existing flows; check `e2e/specs/` (no new flow required).

## Design review

| Mockup element | Decision | AC |
|---|---|---|
| 1 button enabled only after accept/dismiss | accepted (user, 2026-12-13) | AC-1, AC-2 |
| 2 per-agent rows, sparklines, Run all agents, recent runs | accepted; status badge added | AC-52–AC-55 |
| 3 banner, cards with deltas + sparklines, trend chart, range and agent selects, runs table | accepted | AC-31–AC-40 |
| 4 compare cards, prompt diff, Promote | accepted; invalid citations, case-set warning, flipped cases added | AC-43–AC-49 |
| 5 Evals tab: cards, case list, Run all evals, New eval case | accepted; Draft badge + Confirm added | AC-20–AC-30 |
| 6 editor: Diff / Files / PR meta, editable diff, Finding skeleton, valid JSON, last run, Run on save, Run case | accepted | AC-6–AC-19 |
| colour-only deltas | accepted: text "better/worse" | AC-44 |
| Files tab = files parsed from the diff (no separate file contents) | accepted by user | AC-8 |
| Finding skeleton defaults (first hunk line, `WARNING`) | accepted by user | AC-12 |
| Run on save keeps the editor open to show the result | accepted by user | AC-16 |

## Traceability

| AC | User story | Source | Verify |
|---|---|---|---|
| AC-1–AC-5 | US-1 | mockup 1; homework step 2 | component |
| AC-6–AC-19 | US-1, US-2 | mockup 6; acceptance "reviewed before saving"; user change | unit / component |
| AC-20–AC-30 | US-2, US-3 | mockup 5; homework step 5 | unit / component |
| AC-31–AC-40 | US-4 | mockup 3; user change | component |
| AC-41–AC-50 | US-4 | mockups 3, 4; homework "model, prompt version, dataset version, cost" | unit / component |
| AC-51–AC-56 | US-5, US-3 | mockup 2; homework step 6 | component |

## [NEEDS CLARIFICATION]

- none.

## Changelog

- 2026-12-13 — created (draft), from the L06 homework and mockups 1–6; supersedes parts of `M6-eval-dashboard.md`.
- 2026-12-13 — user review: no cuts — per-agent eval page, banner, trend, sparklines, selects, Promote, Run all
  agents, New eval case and the full case editor moved into scope.
- 2026-12-13 — implemented (PR #27): all ACs verified by plan-verifier; e2e 9/9 green.
