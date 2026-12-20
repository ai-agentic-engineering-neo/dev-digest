# Spec: Multi-Agent Review — picker, Configure run, results page (client) | Spec ID: SPEC-05 | Status: implemented

Supersedes: none
Milestone: M7 · Related specs: [server/specs/M7-multi-agent-review.md](../../server/specs/M7-multi-agent-review.md)
Design: `DevDigest Design (standalone) (7).html`, section "Multi-Agent Review — N4" (artboards `ma-config`,
`ma-config-empty`, `ma-cols`, `ma-tabs`, `e-ma`; source `screen_multiagent.jsx` in the bundle) and six
screenshots given with the request.

Written by the `spec-creator` agent (rules: [`.claude/agents/spec-creator.md`](../../.claude/agents/spec-creator.md)).
Status moves draft → approved (by the user, with no open clarification left) → implemented.

## Problem and why

The PR page can run one agent or all enabled agents (`RunReviewDropdown`), and the results of several agents
are read one review at a time. There is no screen that runs a chosen set side by side, shows what it will cost
before the click, follows the parallel lanes live and shows where agents agree or disagree on the same lines.

## Goals / Non-goals

- Goal: pick up to 8 agents from the PR page and from a Configure run page, with a pre-run estimate.
- Goal: one Multi-Agent Review page with Columns and Tabs result modes, live statuses, "View trace" per agent.
- Goal: a "Where agents disagree" block built from the server's location groups.
- Non-goal: Compose Review drawer; Per-Agent Stats; Memory behind "Learn"; "Reply to author"; anything in
  `ci/` or `agent-runner/`; a history list of multi-runs.
- Non-goal: a new trace view — "View trace" opens the existing `RunTraceDrawer` / `LiveLogStream` as they are.

## User stories

- US-1 As a reviewer on a PR page, I want to pick several agents and run them in one action.
- US-2 As a reviewer, I want a Configure run page where I pick a PR and agents and see the estimate before launching.
- US-3 As a reviewer, I want each agent as a live column with status, cost and a link to its trace.
- US-4 As a reviewer, I want one tab per agent with full finding detail and the finding actions.
- US-5 As a reviewer, I want to see, per code location, what every agent of the run said, and filter to conflicts.

## Acceptance criteria (EARS)

### PR page picker (US-1)

- AC-1 The PR page SHALL replace the "Run Review" dropdown with a "Pick agents to run" control that lists every
  workspace agent with a checkbox, its model, a "disabled" hint for a disabled agent, and its estimate.
  Verify: component — mock `/agents` (one disabled) and estimates; open the control; assert rows, hint and estimate text.
- AC-2 WHEN the picker opens, it SHALL have the enabled agents checked.
  Verify: component — two enabled, one disabled → two checked.
- AC-3 The picker's run button SHALL read "Run (N)" for the checked count N, and SHALL be disabled while N = 0
  or N > 8, with the hint "Up to 8 agents per run" when N > 8.
  Verify: unit — label/disabled helper for 0, 2, 9; component — hint text at 9.
- AC-4 WHEN the user runs from the picker, the PR page SHALL send one `POST /pulls/:id/multi-agent-runs` with the
  checked ids, stay on the PR page, and show the new runs in the existing run status. WHILE the PR has a
  multi-run, the PR page SHALL show an "Open in Multi-Agent Review" link to the multi-run returned by
  `GET /pulls/:id/multi-agent-runs/latest`, so the link survives a reload; WHEN that route answers 404, no link
  is shown.
  Verify: component — assert one POST with the ids and N running in run status; after the launch the latest
  read is refetched and the link href carries its id; a fresh render with a latest multi-run shows the link;
  a 404 shows none.
- AC-5 WHILE agents are loading or failed to load, or the workspace has none, the picker SHALL show the
  existing messages `runReview.agentsLoading`, `agentsError`, `noAgents`.
  Verify: component — three renders with mocked responses.
- AC-6 WHERE the PR is merged or closed, the picker SHALL show the existing `runReview.mergedWarning` and still allow a run.
  Verify: component — `warnMerged` → warning text, run button enabled.
- AC-7 The picker SHALL be operable by keyboard: Tab moves between checkboxes, Space toggles one, Escape closes
  the picker and returns focus to its trigger.
  Verify: component — keyboard events; assert checked state and `document.activeElement`.

### Configure run (US-2)

- AC-8 The Configure run page at `/repos/:repoId/multi-agent` SHALL show a PR selector listing the repository's
  open PRs as "#number · title".
  Verify: component — mock PR list (open and merged); only open PRs are options.
- AC-9 The sidebar SHALL have a "Multi-Agent Review" item linking to the current repository's Configure run
  page, marked current on every `/repos/:repoId/multi-agent…` page.
  Verify: component — Sidebar test: href and `aria-current` on that path (nav key equals `activeKeyFor`, INSIGHTS 2026-12-13).
- AC-10 WHILE no PR is chosen, the Configure run page SHALL show the "Pick a pull request first" empty state in
  the agents step and a disabled run button labelled "Select agents".
  Verify: component — initial render; assert text and `disabled`.
- AC-11 WHEN a PR is chosen, the Configure run page SHALL list every agent as a checkbox card with name, the
  agent's latest summary on this PR (else its description) and its estimate "8.2s · $0.06", or "no past runs"
  when the estimate is null; the enabled agents SHALL be checked.
  Verify: component — one agent with summary and estimate, one with description only and no estimate; assert texts and checked state.
- AC-12 WHEN the user presses "Select all", the page SHALL check every agent and the control SHALL read
  "Clear all"; pressing "Clear all" SHALL uncheck every agent.
  Verify: component — click twice; assert checked count and label.
- AC-13 The run button SHALL read "Run multi-agent review (N)" for 2 ≤ N ≤ 8, "Run 1 agent" for N = 1 and
  "Select agents" (disabled) for N = 0; for N > 8 it SHALL be disabled with the hint "Up to 8 agents per run".
  Verify: unit — label helper for 0, 1, 4, 9.
- AC-14 WHILE a PR and at least one agent are chosen, the page SHALL show the total estimate
  "≈ {longest}s · ${sum} · parallel fan-out", where longest is the largest per-agent duration and sum the sum of costs.
  Verify: unit — 8.2/7.4/6.9/7.1 s and 0.06/0.05/0.04/0.05 → "≈ 8.2s · $0.20 · parallel fan-out".
- AC-15 IF some chosen agents have no estimate, THEN the total line SHALL read
  "≈ {longest}s · ${sum}+ · {k} agent(s) without history", counting only agents with an estimate.
  Verify: unit — one null of four → "≈ 8.2s · $0.15+ · 1 agent without history".
- AC-16 WHEN the user presses the run button, the button SHALL show a pending state and ignore further presses
  until the request settles.
  Verify: component — two clicks while pending → one POST.
- AC-17 WHEN the launch succeeds, the page SHALL open `/repos/:repoId/multi-agent/:multiRunId` for the new multi-run.
  Verify: component — router push to the results URL with the returned id.
- AC-18 IF the launch fails (404, 422, 429 rate limit, network), THEN the page SHALL show the error inline,
  stay on Configure run and keep the PR and agent selection.
  Verify: component — `ApiErrorReply(429)`; assert inline message and checked boxes unchanged.
- AC-19 IF the workspace has no agents, THEN the page SHALL show the empty state `runs.page.noAgents`
  ("Enable agents to run reviews" · "Go to Agents").
  Verify: component — empty `/agents`.
- AC-20 WHEN the user opens Configure run from a results page, the page SHALL preselect that run's PR and agents.
  Verify: component — results "Configure run" → selector and checkboxes match the run.

### Results page (US-3, US-4)

- AC-21 The results page SHALL show the PR number and title, "N selected agents · parallel", and the meta line
  "N agents · parallel · {longest}s total · ${sum}" from the server totals.
  Verify: component — mocked multi-run; assert texts (no "worktrees", no "p-queue").
- AC-22 The results page SHALL offer a Columns / Tabs switch, open in Columns, and keep the mode in `?view=`
  and the selected tab in `?agent=`, so a reload keeps both.
  Verify: component — switch to Tabs and select agent 2 → URL has both; render with them → Tabs on agent 2.
- AC-23 In Columns mode the page SHALL show one column per agent in run order, the header with name, status,
  "duration · cost" and score, and a footer with "View trace" and "N findings".
  Verify: component — two-agent run; assert order and header texts.
- AC-24 The page SHALL give each agent a colour and icon from a fixed palette by its column position, the same
  in the column, the tab and the Configure card.
  Verify: unit — palette helper for positions 0–8 (wraps after the last colour).
- AC-25 WHILE an agent's run is `running`, its column header SHALL show a "running" status text and the column
  body a progress placeholder, and the column SHALL switch to its result within 5 s of the run ending, without a reload.
  Verify: component — mock the read as running then done (fake timers); assert the switch.
- AC-26 IF an agent's run failed, was cancelled or was deleted, THEN its column and tab SHALL show "failed",
  "cancelled" or "run deleted", with the error text for a failure and no score.
  Verify: component — failed column with error "Missing API key"; deleted column text.
- AC-27 The page SHALL list a column's findings most severe first, each with severity icon, title and
  file:line, at most 5, followed by "+N more" that opens that agent's tab.
  Verify: unit — sort helper; component — 7 findings → 5 cards and "+2 more"; click → Tabs on that agent.
- AC-28 WHEN the user presses "View trace" in a column or tab, the page SHALL open the existing run trace
  drawer for that run (live log while running, the stored trace after).
  Verify: component — click → drawer with the run id.
- AC-29 IF a done agent has no findings, THEN its column SHALL show "No findings".
  Verify: component.
- AC-30 WHILE the run has more than 5 agents, the Columns view SHALL scroll horizontally with columns at least
  220 px wide (design `ColumnsView`).
  Verify: manual — jsdom has no layout (INSIGHTS 2026-11-29); check 6 agents in the browser.
- AC-31 In Tabs mode the page SHALL show one tab per agent with its name and score, the score coloured ok at
  ≥ 70, warn at ≥ 50 and critical below (design `TabsView`); a running tab SHALL show its status instead of a score.
  Verify: unit — colour helper for 70, 69, 50, 49; component — running tab text.
- AC-32 The selected tab SHALL show the agent card (score, name, summary, "View trace", "duration · cost") and
  the agent's findings as expandable cards with rationale, confidence, suggested fix, Accept, Dismiss and
  Turn into eval case, behaving as on the PR page.
  Verify: component — expand a card; assert the four parts and the three buttons.
- AC-33 The finding card on the results page SHALL show a disabled "Learn" button with the hint "Coming soon",
  and SHALL show no "Reply to author" button.
  Verify: component — Learn is disabled with the hint; no button named "Reply to author".
- AC-34 WHEN the user accepts or dismisses a finding on the results page, the page SHALL call the existing
  finding action and show the finding as accepted or dismissed, and the PR page SHALL show the same state.
  Verify: component — `POST /findings/:id/accept`; assert the tag; the PR's reviews and the multi-run read are invalidated.
- AC-35 IF the multi-run id is unknown, THEN the results page SHALL show a not-found state with a link to Configure run.
  Verify: component — 404 from the read.
- AC-36 WHILE the multi-run read is loading or failed, the page SHALL show a loading state or an error with a retry button.
  Verify: component — pending and 500 responses.

### Where agents disagree (US-5)

- AC-37 Under the results of both modes, the page SHALL show one card per location group, in the server's
  order, with "file:line", the group title and one cell per agent of the run with the agent name and its take:
  severity label in its colour, "did not flag", "failed", "cancelled", "running" or "run deleted".
  Verify: component — group with flagged, not_flagged and failed takes; assert the three texts in order.
- AC-38 The block SHALL never show an agent that is not part of the run.
  Verify: component — 2-agent run → every card has 2 cells.
- AC-39 A "did not flag" cell SHALL show no reason text; a flagged cell SHALL show the finding title, and a
  "dismissed" mark for a dismissed finding.
  Verify: component — not_flagged cell has only the label; dismissed finding shows the mark.
- AC-40 WHEN the user clicks a flagged cell, the page SHALL switch to Tabs on that agent with that finding expanded.
  Verify: component — click → `?view=tabs&agent=<id>`, the finding card is expanded.
- AC-41 WHEN the user turns "Show only conflicts" on, the block SHALL show only groups the server marks as
  conflicts; off (the default) shows every group.
  Verify: component — 3 groups, 1 conflict; toggle → 1 card.
- AC-42 IF the run has no groups, THEN the block SHALL show "No findings to compare"; IF the toggle is on and
  no group is a conflict, THEN it SHALL show "Agents agree on every location".
  Verify: component — both cases.
- AC-43 WHILE any agent of the run is running, the block SHALL show "Comparison updates as agents finish".
  Verify: component — one running column → note present.
- AC-44 IF the run has one agent, THEN the page SHALL not show the "Where agents disagree" block.
  Verify: component — one-column run → no block heading.
- AC-45 The toggle SHALL be a switch with the accessible name "Show only conflicts", and a take SHALL be told
  apart by its text, not by colour alone.
  Verify: component — `getByRole('switch', { name })`; severity text present beside the dot.

## Edge cases

- No PR → AC-10. No agents → AC-19. No estimate → AC-11, AC-15. Merged PR → AC-6. More than 8 agents → AC-3, AC-13.
- Launch errors, double click → AC-16, AC-18. Unknown run → AC-35. Loading/error → AC-36.
- Running, failed, cancelled, deleted lanes → AC-25, AC-26. Many agents → AC-30. Many findings → AC-27.
- One-agent run → AC-44. Same finding accepted on another page → AC-34 (shared cache).

## Non-functional

- Accessibility: every checkbox card is a labelled checkbox; the mode switch exposes the selected mode
  (`aria-pressed`); the conflicts toggle is a named switch (AC-45); keyboard on the picker (AC-7).
- Performance: the results page polls the multi-run read no more often than every 4 s while a run is
  `running` (the existing `usePrActiveRuns` interval) and stops when no run is running.
- Reliability: a failed estimate read leaves the estimate blank and the run button usable.
- i18n: every new text is a key under `messages/en/`; the existing `runs.page.meta` text "fan-out via p-queue"
  is replaced by "parallel".

## Inputs (provenance)

- Agents list `[reused: /agents]`; PR list `[reused: /repos/:id/pulls]`; finding actions, eval case draft
  `[reused: PR page, SPEC-04]`; run trace and live log `[reused: RunTraceDrawer, LiveLogStream, /runs/:id/events]`.
- Multi-run columns, totals, location groups `[deterministic: server multi-run read]`.
- Estimates and card summaries `[deterministic: server estimate route]`; totals in the browser are arithmetic on them.
- No model call from the client.

## Untrusted inputs

Finding titles, rationales and suggestions, review summaries (model output from the PR) and the PR title are
rendered as text or through the existing `Markdown` primitive, as on the PR page; nothing is injected as HTML.
No new outside text.

## Module interactions

- Pages: `/repos/:repoId/multi-agent` (Configure run) and `/repos/:repoId/multi-agent/:multiRunId` (results);
  a sidebar item with key `multi-agent` (`src/vendor/ui/nav.ts`, a deliberate extension), which
  `activeKeyFor` already returns for `/multi-agent` (`src/components/app-shell/helpers.ts:19`).
- PR page: the picker replaces `RunReviewDropdown`. `@devdigest/ui` `Dropdown` closes on click with a fixed
  item list (INSIGHTS 2026-11-23), so the picker is a local popover.
- Shared components (accepted): the finding card and `RunTraceDrawer` now serve two routes, so they move from
  the PR route folder to `src/components/` (frontend-architecture rule: move, no copy).
- Contracts consumed: `MultiAgentRun`, `MultiAgentRunStarted`, `AgentEstimate` and friends — changed in both
  shared copies (server spec).
- Routes: `POST /pulls/:id/multi-agent-runs`, `GET /multi-agent-runs/:id`,
  `GET /pulls/:id/multi-agent-runs/latest` (PR-page link, AC-4), `GET /agents/estimates`;
  finding actions; `/runs/:id/events`; `/runs/:id/trace`.
- Contract notes: a column's findings are `FindingRecord[]` (the same type the PR page renders), and
  `MultiAgentRun.total_duration_ms` may be `null` while no run has ended (AC-21 then shows no total time).
- URL state: multi-run id in the path; `?view=` and `?agent=`.
- Cache: finding actions invalidate the PR's reviews and the multi-run read.

## Suggested phasing (for the planner)

One spec, two phases: (a) picker, Configure run, results page with columns, tabs and live statuses
(AC-1–AC-36); (b) the "Where agents disagree" block (AC-37–AC-45).

## Design review

| # | Element | Gap or proposal | Decision |
|---|---|---|---|
| D1 | Meta "fan-out via worktrees" | Not true without `agent-runner` | accepted: "parallel" (AC-21) |
| D2 | Disagree block shows agents not in the run | Mock artefact | accepted: run's agents only (AC-38) |
| D3 | "did not flag" reason | No producer | accepted: no reason (AC-39) |
| D4 | No running/failed/cancelled/deleted column, no loading/error/not-found page | Added | accepted (AC-25, AC-26, AC-35, AC-36) |
| D5 | Configure card text = past summary on this PR | Source | accepted: latest summary, else description (AC-11) |
| D6 | Agent colour and icon | No field on agents | accepted: palette by position (AC-24) |
| D7 | "Reply to author", "Learn" | No server action | accepted: Learn disabled "Coming soon", Reply hidden (AC-33) |
| D8 | Mode and tab not in the URL | Lost on reload | accepted (AC-22) |
| D9 | Group card is not clickable | Click a flagged cell → finding in Tabs | accepted (AC-40) |
| D10 | "every enabled agent" vs "2 selected agents" | Two texts | accepted: "selected" (AC-21) |
| D11 | Multi-select in a dropdown | `Dropdown` cannot | constraint: local popover |
| D12 | Long columns | "+N more" → tab | accepted (AC-27) |
| D13 | Empty texts in the block | Three distinct texts | accepted (AC-42, AC-43) |
| D14 | One-agent run | Block is meaningless | accepted: hidden (AC-44) |

## Traceability

| AC | User story | Source | Verify |
|---|---|---|---|
| AC-1 | US-1 | request item 1 | component |
| AC-2 | US-1 | answer Q13 | component |
| AC-3 | US-1 | answer Q7 (max 8) | unit, component |
| AC-4 | US-1 | request item 2; answers Q3, Q14; amendment 2 (server AC-14) | component |
| AC-5 | US-1 | existing `RunReviewDropdown` states | component |
| AC-6 | US-1 | existing merged warning | component |
| AC-7 | US-1 | NF accessibility | component |
| AC-8 | US-2 | design step 1; answer Q16 | component |
| AC-9 | US-2 | answer Q16; INSIGHTS 2026-12-13 | component |
| AC-10 | US-2 | artboard `ma-config-empty` | component |
| AC-11 | US-2 | design `PersonaPickCard`; answers Q13, Q15 | component |
| AC-12 | US-2 | design Select all / Clear all | component |
| AC-13 | US-2 | design `RunConfig` labels; answer Q7 | unit |
| AC-14 | US-2 | request item 1; design estimate | unit |
| AC-15 | US-2 | answer Q17 | unit |
| AC-16 | US-2 | edge case: double click | component |
| AC-17 | US-2 | design `onRun`; answer Q16 | component |
| AC-18 | US-2 | edge case: launch error | component |
| AC-19 | US-2 | artboard `e-ma`; `runs.page.noAgents` | component |
| AC-20 | US-2 | design "Configure run" button | component |
| AC-21 | US-3 | design header + `MetaRow`; D1, D10; answer Q12 | component |
| AC-22 | US-3 | request item 5; D8; answer Q18 | component |
| AC-23 | US-3 | design `ColumnsView` | component |
| AC-24 | US-3 | D6; answer Q22 | unit |
| AC-25 | US-3 | request item 6 (live statuses); D4 | component |
| AC-26 | US-3 | D4; server AC-16 | component |
| AC-27 | US-3 | design column findings; D12; answer Q21 | unit, component |
| AC-28 | US-3 | request item 6 | component |
| AC-29 | US-3 | edge case: empty column | component |
| AC-30 | US-3 | design `ColumnsView` overflow | manual |
| AC-31 | US-4 | design `TabsView` | unit, component |
| AC-32 | US-4 | request item 5; design `FindingCard` | component |
| AC-33 | US-4 | D7; answer Q19 | component |
| AC-34 | US-4 | existing finding actions | component |
| AC-35 | US-3 | edge case: unknown id | component |
| AC-36 | US-3 | D4 | component |
| AC-37 | US-5 | request item 4; design `ConflictsSection` | component |
| AC-38 | US-5 | D2 | component |
| AC-39 | US-5 | D3; answers Q5, Q11 | component |
| AC-40 | US-5 | D9; answer Q23 | component |
| AC-41 | US-5 | design toggle | component |
| AC-42 | US-5 | D13 | component |
| AC-43 | US-5 | D13 | component |
| AC-44 | US-5 | D14; answer Q20 | component |
| AC-45 | US-5 | NF accessibility | component |

## [NEEDS CLARIFICATION]

- none

## Changelog

- 2026-12-20 — created (draft) from the L07 worktree-A request and the N4 design.
- 2026-12-20 — applied the user's answers (Q12–Q23 and the server ones that reach the UI): repo-scoped route and
  sidebar item, picker preselection and stay-on-page, max 8 agents, card summary, partial estimate wording, URL
  state, Learn disabled / Reply hidden, palette by position, "+N more", click-through, one-agent run hides the
  block; shared finding card and trace drawer; markers removed; suggested phasing added.
- 2026-12-20 — approved by the user.
- 2026-12-20 — amendments decided by the user after the planner's requirements review (no AC renumbered;
- 2026-12-20 — implemented (plan `docs/plans/m7-multi-agent-review.md`); manual browser checks and the 300 ms read timing still open.
  status kept approved): AC-4's "Open in Multi-Agent Review" link comes from
  `GET /pulls/:id/multi-agent-runs/latest` (survives a reload, hidden on 404), added to Module interactions;
  contract notes (`FindingRecord[]` findings, nullable total duration); a review deleted under a `done` run
  shows as "run deleted" (server AC-16, covered by AC-26 and AC-37).
