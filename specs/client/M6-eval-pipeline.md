# Spec: Eval Pipeline (client)
Spec ID: SPEC-22
Status: approved
Supersedes: —
Milestone: M6 · Related: SPEC-21 ([specs/server/M6-eval-pipeline.md](../server/M6-eval-pipeline.md)), SPEC-05 ([specs/client/M2-skills.md](M2-skills.md)), SPEC-02 ([specs/client/M1-run-cost-badge.md](M1-run-cost-badge.md)) · Design: `screen_agents.jsx` (EvalsTab, artboard "Agent Editor · Evals"), `components2.jsx` (EvalCaseRow), `screen_cizruns.jsx` (artboard "Eval Case Editor (N3)"), `screen_skills.jsx` (ScreenEval), `chrome.jsx` (SKILLS LAB nav), `findings.jsx` (FindingCard); L06 task PDF (Compare modal "v6 → v7", agent Evals tab, Eval Dashboard, agent drill-down)

## Problem and user
A workspace user who changes an agent's system prompt, model or skills has no place in
the studio to check what the change did. Findings already carry accept and dismiss
decisions on the PR page, but there is no action that keeps them as test cases, the agent
editor has only the Config and Skills tabs, and the SKILLS LAB sidebar has no Eval
Dashboard even though the shell already knows the `/eval` route. The design shows an
Evals tab, an eval case editor with raw JSON and a skill-level dashboard; the L06 task
shows a per-agent dashboard and a Compare modal.

With this feature the user adds an accepted or dismissed finding to the agent's eval set
from the finding card, reviews and edits the case before saving, runs the whole set from
the agent's Evals tab, watches progress, reads metrics and invalid citations, and compares
two runs with metric deltas, fixed and regressed cases and a system prompt diff. The Eval
Dashboard lists every agent's latest eval run and leads to the agent's Evals tab.

```mermaid
flowchart LR
  card[Finding card: accepted or dismissed] --> act[Add to eval set]
  act --> modal[Eval case modal: review, edit, confirm]
  modal --> saved[In eval set + toast Open Evals]
  saved --> tab[Agent Evals tab]
  tab --> run[Run all evals]
  run --> prog[Progress k of N]
  prog --> metrics[Metric cards + history]
  metrics --> sel[Select two runs]
  sel --> cmp[Compare view]
  dash[Eval Dashboard] --> tab
  tab --> dash
```

### Task acceptance map
| Task item | AC |
|---|---|
| Turn an accepted or dismissed finding into an eval case | AC-1, AC-4, AC-11 |
| A case from a finding can be reviewed before saving | AC-5, AC-6, AC-7, AC-8 |
| View and edit the stored expectation | AC-18, AC-21 |
| Run the agent on the frozen set | AC-23, AC-24, AC-25 |
| Metrics and the number of invalid citations | AC-19, AC-20, AC-31 |
| Run history and comparison of two configurations | AC-31, AC-32, AC-34, AC-36, AC-37 |
| Model, prompt version, dataset version and cost of each run | AC-31, AC-38 |
| Eval Dashboard in the left sidebar with latest runs per agent | AC-40, AC-41, AC-42 |
| At least 8 curated cases (curated by the user through these screens) | AC-1, AC-11 |

## Goals / Non-goals
**Goals**
- G-1 Let a reviewer add an accepted or dismissed finding to an agent's eval set after reviewing and editing the case.
- G-2 Give each agent an Evals tab with its cases, metrics, a run action with progress and its run history.
- G-3 Compare two runs of one agent: metric deltas, fixed and regressed cases, config and system prompt diff.
- G-4 Give the workspace an Eval Dashboard with every agent's latest eval run and a path to its Evals tab.
- G-5 Show every state honestly: empty, loading, error, running, stale, unknown cost, metrics without a value.

**Non-goals**
- NG-1 A case editor for cases from scratch (pasted diff), the "Files" input tab, "Run on save", "Finding skeleton" and "Run case" from the N3 design; a run always covers the whole set.
- NG-2 Raw JSON editing of expectations; expectations are edited in a form.
- NG-3 Trend chart, sparklines, tooltip with trials, regression alert banner and the "30 days" filter.
- NG-4 Cancelling a run, replaying a past version and "Promote v7" in the Compare view.
- NG-5 Skill evals on the Skills Lab skill editor.
- NG-6 Live updates over SSE; the client polls a running eval run.
- NG-7 A separate agent drill-down page; the dashboard leads to the agent's Evals tab, which holds the metric cards, history and Compare.
- NG-8 Editing the frozen input (diff, PR title, PR body) of a stored case.

## User stories
- US-1 As a reviewer, I want an action on an accepted or dismissed finding card, so that I can keep that decision as an eval case. (G-1 → AC-1, AC-2, AC-3, AC-4)
- US-2 As a reviewer, I want to review and edit the case (name, agent, expectation, scope, notes) and confirm a `must_not_flag` before saving, so that only correct cases enter the set. (G-1, G-5 → AC-5, AC-6, AC-7, AC-8, AC-9, AC-10, AC-11, AC-12, AC-13, AC-14, AC-15)
- US-3 As a workspace user, I want an Evals tab with the case list, metrics and edit and delete actions, so that I curate an agent's eval set in one place. (G-2, G-5 → AC-16, AC-17, AC-18, AC-19, AC-20, AC-21, AC-22, AC-45)
- US-4 As a workspace user, I want to run all evals and see progress, errors and the stale state, so that I know when results are ready and current. (G-2, G-5 → AC-23, AC-24, AC-25, AC-26, AC-27, AC-28, AC-29, AC-30)
- US-5 As a workspace user, I want a run history with model, versions, metrics, invalid citations and cost, and to compare two runs, so that I see what my change did. (G-2, G-3 → AC-31, AC-32, AC-33, AC-34, AC-35, AC-36, AC-37, AC-38, AC-39)
- US-6 As a workspace user, I want an Eval Dashboard of all agents with their latest run, so that I see which agent regressed or needs a rerun. (G-4, G-5 → AC-40, AC-41, AC-42, AC-43, AC-44)
- US-7 As a keyboard or screen reader user, I want every eval control reachable and every status readable without colour, so that I can use the feature without a mouse or colour vision. (G-5 → AC-46, AC-47, AC-48, AC-49)

## Acceptance criteria (EARS)
Eval case modal from a finding:

```mermaid
stateDiagram-v2
  [*] --> LoadingDraft : Add to eval set
  LoadingDraft --> Editing : draft 200
  LoadingDraft --> LoadError : request failed
  LoadError --> LoadingDraft : Retry
  LoadingDraft --> AlreadyInSet : existing_case_id
  Editing --> LoadingDraft : toggle Include whole PR diff (fields kept)
  Editing --> Saving : Save (confirmation checked when must_not_flag)
  Saving --> [*] : 201, modal closes, toast
  Saving --> Editing : 409 or 422, error inline, fields kept
  Editing --> [*] : Cancel or Esc
```

### P1 — Finding card and eval case modal
- [ ] AC-1 WHILE a finding is accepted or dismissed and has no eval case, the finding card shall show an "Add to eval set" action. (verify: unit)
- [ ] AC-2 WHILE a finding is neither accepted nor dismissed, the finding card shall not show the "Add to eval set" action. (verify: unit)
- [ ] AC-3 WHILE a finding has an eval case, the finding card shall show an "In eval set" link to the Evals tab of that case's agent in place of the action. (verify: unit)
- [ ] AC-4 WHEN the user activates "Add to eval set", the client shall open the eval case modal and load the draft with scope `file`. (verify: unit)
- [ ] AC-5 The eval case modal shall show editable name, agent, expectation kind, file, start line, end line and notes, and the read-only input diff with its size. (verify: unit)
- [ ] AC-6 WHEN the user switches "Include whole PR diff" on or off, the eval case modal shall reload the draft with scope `pr` or `file` and keep every edited field. (verify: unit)
- [ ] AC-7 WHILE the expectation kind is `must_not_flag`, the eval case modal shall show the checkbox "I confirm this location should not be flagged" and keep Save disabled until it is checked. (verify: unit)
- [ ] AC-8 WHILE the draft has `location_in_diff: false`, the eval case modal shall show the warning "This location is not in the diff anymore — adjust the lines or the PR has changed". (verify: unit)
- [ ] AC-9 IF the draft has an `existing_case_id`, THEN the eval case modal shall show "Already in eval set" with a link to the case's Evals tab and no Save button. (verify: unit)
- [ ] AC-10 WHILE the draft has no agent, the eval case modal shall keep Save disabled until the user picks an agent of the workspace. (verify: unit)
- [ ] AC-11 WHEN the API returns 201 for Save, the client shall close the eval case modal and show the toast "Added to <agent> eval set" with an "Open Evals" link. (verify: unit)
- [ ] AC-12 IF Save returns an error, THEN the eval case modal shall stay open with every edited field kept and show the error message next to the failing field or at the top. (verify: unit)
- [ ] AC-13 IF Save returns 409 `eval_case_head_changed`, THEN the eval case modal shall offer "Reload draft", which reloads the draft and keeps name, notes and agent. (verify: unit)
- [ ] AC-14 IF the draft fails to load, THEN the eval case modal shall show the error with a Retry button. (verify: unit)
- [ ] AC-15 WHILE the draft has `too_large: true`, the eval case modal shall show the input size and the 200 KB limit and keep Save disabled. (verify: unit)

### P1 — Evals tab: cases and metrics
- [ ] AC-16 The agent editor shall show an Evals tab after Skills that opens with `?tab=evals`. (verify: unit)
- [ ] AC-17 WHEN the agent has no eval case, the Evals tab shall show "No eval cases yet" with the hint "Open a PR, accept or dismiss a finding and add it to the eval set". (verify: unit)
- [ ] AC-18 The Evals tab shall list each case with its name, expectation summary (count per kind and the first `file:start-end`), a status icon with the text `pass`, `fail`, `errored` or `never run`, and "found x of y · flagged z" from its latest result. (verify: unit)
- [ ] AC-19 WHILE the agent has a `done` eval run, the Evals tab shall show four metric cards for the newest one: Recall, Precision, Citation accuracy and Cases passed `x/y`, each with the signed delta and an arrow against the previous `done` run. (verify: unit)
- [ ] AC-20 WHILE the agent has a `done` eval run, the Evals tab shall show the invalid citation count of the newest one. (verify: unit)
- [ ] AC-21 WHEN the user chooses Edit on a case, the client shall open the eval case modal with name, notes and 1–20 expectations (kind, file, start line, end line) editable and the input read-only, and save it with `PUT /eval-cases/:id`. (verify: unit)
- [ ] AC-22 WHEN the user chooses Delete on a case, the client shall ask "Delete eval case <name>? Past runs keep their copy." and call `DELETE /eval-cases/:id` only after confirmation. (verify: unit)

### P1 — Running the set
- [ ] AC-23 The Evals tab shall show the button "Run all evals (N)" with the hint "v<agent version> · d<dataset version> · N cases · at least N model calls". (verify: unit)
- [ ] AC-24 WHEN the user clicks "Run all evals", the client shall call `POST /agents/:id/eval-runs` and show the progress "Running k of N cases". (verify: unit)
- [ ] AC-25 WHILE an eval run of the agent is `queued` or `running`, the client shall poll that run every 2 s and keep "Run all evals" disabled. (verify: unit)
- [ ] AC-26 WHEN a polled run reaches `done` or `failed`, the client shall refresh the case list, the metric cards, the history and the dashboard data. (verify: unit)
- [ ] AC-27 IF the run reaches `failed`, THEN the Evals tab shall show its error text. (verify: unit)
- [ ] AC-28 IF the run request returns 409 `eval_run_active`, THEN the client shall show the progress of that active run. (verify: unit)
- [ ] AC-29 IF the run request returns 400 `no_api_key`, THEN the Evals tab shall show "No API key for <provider>" with a link to Settings → API Keys. (verify: unit)
- [ ] AC-30 WHILE the agent is `stale`, the Evals tab shall show the banner "Config or eval set changed since the last run" with a Run button. (verify: unit)

### P2 — History and Compare
- [ ] AC-31 The Evals tab shall list the agent's eval runs newest first with a selection checkbox, ran at, agent version, model, dataset version, recall, precision, citation accuracy, invalid citations, cases passed `x/y`, cases errored when above 0, cost and status. (verify: unit)
- [ ] AC-32 WHILE exactly two `done` runs are selected, the Evals tab shall enable the Compare button. (verify: unit)
- [ ] AC-33 WHEN the user clicks Compare, the client shall open the Compare view with the older run as base and the newer run as head. (verify: unit)
- [ ] AC-34 The Compare view shall show the title "v<base agent version> → v<head agent version>" and cards for Recall, Precision, Citation accuracy and Cost with "old → new", a signed delta and ▲ or ▼. (verify: unit)
- [ ] AC-35 IF the comparison has `same_dataset: false`, THEN the Compare view shall show "Different eval sets (d<base> vs d<head>) — deltas are not like for like". (verify: unit)
- [ ] AC-36 The Compare view shall list the names of `fixed` and `regressed` cases with their counts and the counts of unchanged and one-side-only cases. (verify: unit)
- [ ] AC-37 The Compare view shall show a line diff of the two system prompts with `+` and `-` line markers and the legend "v<base> (old) · v<head> (new)", or "No prompt change" when they are equal. (verify: unit)
- [ ] AC-38 The Compare view shall show the model, provider, dataset version, cost and skill versions of both runs and mark each value that differs. (verify: unit)
- [ ] AC-39 WHEN the user closes the Compare view with Close or Esc, the client shall return focus to the Compare button. (verify: unit)

### P2 — Eval Dashboard
- [ ] AC-40 The sidebar shall show "Eval Dashboard" in SKILLS LAB, linking to `/eval` and marked active on `/eval`. (verify: unit)
- [ ] AC-41 The Eval Dashboard shall show one row per agent with name, model, "Last run v<version> · <date> · x/y pass", recall, precision, citation accuracy and a "Stale" badge when `stale` is true. (verify: unit)
- [ ] AC-42 The Eval Dashboard shall show the table "Recent eval runs · all agents" with agent, date, agent version, recall, precision, citation accuracy and cases passed `x/y`. (verify: unit)
- [ ] AC-43 WHEN the user activates an agent row, the client shall open that agent's Evals tab. (verify: unit)
- [ ] AC-44 WHEN no agent has an eval case or run, the Eval Dashboard shall show "No eval runs yet" with the hint to add cases from findings. (verify: unit)

### P1 — States, a11y and rendering
- [ ] AC-45 IF the Evals tab or the Eval Dashboard fails to load, THEN the client shall show the error with a Retry button. (verify: unit)
- [ ] AC-46 The client shall show a metric whose value is `null` as "n/a" and a cost that is `null` as "unknown". (verify: unit)
- [ ] AC-47 The client shall show every pass, fail, errored, stale and delta state with text or a sign in addition to colour. (verify: unit)
- [ ] AC-48 WHILE the eval case modal or the Compare view is open, the client shall keep keyboard focus inside it and close it on Esc. (verify: unit)
- [ ] AC-49 The client shall give every icon-only control (Run, Edit, Delete) an accessible name. (verify: unit)
- [ ] AC-50 The client shall render diffs, PR titles and bodies, finding text, case names, notes and system prompts as plain text, never as HTML or Markdown. (verify: unit)

## Edge cases
- EC-1 Finding not decided → no action on the card (→ AC-2).
- EC-2 Finding already in the eval set → "In eval set" link; opening the draft shows "Already in eval set" (→ AC-3, AC-9).
- EC-3 Review agent deleted → agent picker required before Save (→ AC-10).
- EC-4 PR changed after the review, lines not in the diff → warning; Save returns 422 shown inline (→ AC-8, AC-12).
- EC-5 PR head moved between draft and Save → "Reload draft" (→ AC-13).
- EC-6 Whole-PR diff over 200 KB → size, limit, Save disabled; switching back to file scope keeps the fields (→ AC-6, AC-15).
- EC-7 Dismissed finding, confirmation unchecked → Save disabled (→ AC-7).
- EC-8 `must_find` and `must_not_flag` overlap after editing → 422 `eval_expectations_overlap` shown inline (→ AC-12).
- EC-9 Draft request fails → error and Retry (→ AC-14).
- EC-10 Agent with no cases → Evals tab empty state; Run disabled (→ AC-17, AC-23).
- EC-11 Run started from another tab → 409 → the client shows the active run's progress (→ AC-28).
- EC-12 No provider key → message with a Settings link (→ AC-29).
- EC-13 Run fails (every case errored or server restart) → error text shown, Run enabled again (→ AC-25, AC-27).
- EC-14 Some cases errored in a `done` run → errored count in history and per case status `errored` (→ AC-18, AC-31).
- EC-15 Case edited while a run is going → the run is unaffected; after it ends the tab shows `stale` (→ AC-26, AC-30).
- EC-16 Only one run, or a `failed` run selected → Compare disabled (→ AC-32).
- EC-17 Compared runs used different eval sets → warning (→ AC-35).
- EC-18 Same system prompt in both runs → "No prompt change" (→ AC-37).
- EC-19 Precision without true or false positives → "n/a"; model price unknown → cost "unknown" (→ AC-46).
- EC-20 100+ runs in history → the list shows the 50 newest the API returns (→ AC-31).
- EC-21 Very long case name, file path or system prompt → truncated with the full text in a tooltip or a scrollable block; prompt diff scrolls (→ AC-18, AC-37).
- EC-22 Dashboard or Evals tab request fails → error and Retry (→ AC-45).
- EC-23 Diff, PR body or finding text contains HTML or Markdown → shown as text (→ AC-50).
- EC-24 User leaves the Evals tab while a run is going → on return the client finds the active run and resumes polling (→ AC-25, AC-28).

## Non-functional requirements
- NFR-1 performance — the Evals tab and the Eval Dashboard render 50 cases, 50 runs and 50 agent rows within 500 ms after the responses arrive; polling makes at most one request every 2 s per running run and stops when the run ends (AC-25, AC-31, AC-41). (verify: unit)
- NFR-2 cost — the client starts no model call except through "Run all evals"; viewing, editing, comparing and the dashboard make 0 model calls (AC-24). (verify: unit)
- NFR-3 security — all untrusted text is rendered as plain text; the client shows no API key and sends no diff or PR text to the API on Save (the server loads them from the finding id, scope and head SHA) (AC-11, AC-50). (verify: unit)
- NFR-4 compatibility — the client imports eval contracts as types only from its `@devdigest/shared` copy, which is byte-identical to the server copy for the eval contract set; finding cards without `eval_case_id` still render (AC-1, AC-3). (verify: unit, contract)
- NFR-5 observability — n/a: the client adds no logs; run status, errors and costs are shown in the UI from the API (SPEC-21 NFR-5).
- NFR-6 testing — component tests mock the API with fixtures of the eval contracts and cover each state of the eval case modal, the Evals tab, the Compare view and the Eval Dashboard; no real network call (AC-7, AC-12, AC-25, AC-35). (verify: unit)
- NFR-7 a11y — WCAG 2.2 AA: every control reachable by keyboard in visual order with a visible focus ring, modals trap focus and restore it, status never by colour alone, icon-only controls named (AC-39, AC-47, AC-48, AC-49). (verify: unit, manual)
- NFR-8 i18n — every visible string comes from the `eval` messages namespace in `messages/en/eval.json` (template strings replaced), with plural forms for case and run counts; percentages, costs and dates use the locale formatter (AC-46). (verify: unit)

## Inputs and provenance
| Input | Source (module · route / contract / table) | Source of truth | Notes (freshness, limits, model call?) |
|---|---|---|---|
| Finding with accept / dismiss state and `eval_case_id` | server reviews · review responses (`FindingRecord`) | server | refreshed after accept, dismiss and Save |
| Eval case draft | server eval · `GET /findings/:id/eval-case-draft` (`EvalCaseDraft`) | server | not stored; reloaded on scope change |
| Cases and dataset version | server eval · `GET /agents/:id/eval-cases` | server | refreshed after Save, Edit, Delete, run end |
| Run summaries and details | server eval · `GET /agents/:id/eval-runs`, `GET /eval-runs/:id` | server | polled every 2 s while running |
| Comparison | server eval · `GET /eval-runs/compare` (`EvalCompare`) | server | computed by the server without a model |
| Dashboard | server eval · `GET /eval/dashboard` (`EvalDashboard`) | server | refreshed on page load and run end |
| Agents for the picker | server agents · `GET /agents` | server | workspace agents only |

```mermaid
sequenceDiagram
  participant U as User
  participant P as PR page / Evals tab / Eval Dashboard
  participant API as API
  U->>P: Add to eval set
  P->>API: GET /findings/:id/eval-case-draft?scope=file
  API-->>P: EvalCaseDraft
  U->>P: edit, confirm, Save
  P->>API: POST /agents/:id/eval-cases
  alt 201
    API-->>P: EvalCase (toast, card shows In eval set)
  else 409 or 422
    API-->>P: error (modal stays, fields kept)
  end
  U->>P: Run all evals
  P->>API: POST /agents/:id/eval-runs
  API-->>P: 202 EvalRunSummary (queued)
  loop every 2 s while queued or running
    P->>API: GET /eval-runs/:id
    API-->>P: status, k of N
  end
  P->>API: GET /agents/:id/eval-cases, GET /agents/:id/eval-runs
  U->>P: select two runs, Compare
  P->>API: GET /eval-runs/compare?base&head
  API-->>P: EvalCompare
```

The client owns no eval data; every number comes from the API (SPEC-21). The system
prompt line diff is computed in the client from the two prompts of `EvalCompare`.

## Untrusted inputs
| Input | Why untrusted | Required handling | AC |
|---|---|---|---|
| Diff in the draft and the case | Repo content from PR authors | Plain text, read-only, never sent back on Save | AC-5, AC-50 |
| PR title and body | Written by the PR author | Plain text | AC-50 |
| Finding title, file and lines in the draft | Model output | Plain text; file and lines editable and validated by the API | AC-5, AC-12 |
| System prompts in the Compare view | Workspace text that may contain markup | Plain text line diff | AC-37, AC-50 |
| Error messages from the API | May echo user input | Plain text | AC-12, AC-27 |

## Open questions
- Q-1 Exact copy of hints, warnings and toasts — non-blocking — user — keep the texts in the AC; final wording can change in `messages/en/eval.json` without a spec change.
- Q-2 Placement of the Compare view (modal as in the task PDF vs a side drawer) — non-blocking — для planner — modal, as in the task PDF.
