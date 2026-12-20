# Spec: Export to CI — wizard, agent CI tab, CI Runs page (client) | Spec ID: SPEC-06 | Status: implemented

Supersedes: none
Milestone: M6 (roadmap: "Export to CI"), built in the L07 parallel-worktree lab as worktree B ·
Related specs: [server/specs/M6-export-to-ci.md](../../server/specs/M6-export-to-ci.md)
Design: `DevDigest Design (standalone) (7).html`, section "CI & Export — N11 / N12 / N13": `export` (N12 wizard,
modal over the agent CI tab), `agent-ci` (Agent Editor · CI tab), `ci-runs` (N13), `e-ci` (CI Runs empty);
screenshots of wizard step Target and of CI Runs. `agent-perf` (N11) is out of scope.

Written by the `spec-creator` agent (rules: [`.claude/agents/spec-creator.md`](../../.claude/agents/spec-creator.md)).
Status moves draft → approved (by the user, with no open clarification left) → implemented.

## Problem and why

The agent editor has Config, Skills, Context and Evals tabs; "Stats and CI arrive with their own milestones"
(`src/app/agents/[id]/constants.ts:12`). There is no way to deploy an agent to CI from the studio and no page of
CI runs, although `activeKeyFor` already maps `/ci-runs` (`src/components/app-shell/helpers.ts:29`) and
`@devdigest/ui` ships `ExportWizardSteps`. This spec adds the CI tab, the four-step wizard and the CI Runs page
over the server routes of SPEC-06.

## Goals / Non-goals

- Goal: an agent CI tab with installations, "Fail CI on", CI-run history, "Add to CI" and "Update CI config".
- Goal: a wizard Target → Preview → Configure → Install that ends in a PR URL or a zip download.
- Goal: a `/ci-runs` page with filters and auto-refresh.
- Non-goal: Agent Performance (N11, roadmap M8) and the agent Stats tab.
- Non-goal: the multi-agent page and the PR feed; CI runs do not appear in a PR's run history.
- Non-goal: a trace view for CI runs; the row links to the Actions job instead.
- Non-goal: a "Source" column and "All sources" filter (only GitHub Actions works in this milestone).

## User stories

- US-1 As an agent author, I want to start the export from the agent's CI tab and pick repository and target.
- US-2 As an agent author, I want to see and edit every file before anything is sent to GitHub.
- US-3 As an agent author, I want to choose triggers and how results are posted, and to understand how to block merges.
- US-4 As an agent author, I want to finish with a PR on `devdigest/ci`, or a zip when the PR cannot be opened.
- US-5 As an agent author, I want to see where the agent is installed, whether each install is current, and its CI runs.
- US-6 As a reviewer, I want one page of CI runs across agents and repositories, with a link to each Actions job.

## Acceptance criteria (EARS)

The UX proposals (AC-19 zip wording, AC-26, AC-26a, AC-32a, AC-35) were accepted by the user at approval on 2026-12-20.

### CI tab (US-1, US-5)

- AC-1 The agent editor SHALL show a `CI` tab after `Evals`, reachable as `?tab=ci`.
  Verify: component — render with `?tab=ci`; CI tab content shows.
- AC-2 WHILE the agent has no installation, the CI tab SHALL show "Not in CI yet" with an "Add to CI" button that
  opens the wizard on step Target.
  Verify: component — installations `[]`; click "Add to CI"; dialog "Export to CI" on Target.
- AC-3 WHILE the agent has installations, the CI tab SHALL list one row per installation with repository, target,
  state (PR open / Active / PR closed), workflow version and the status and relative time of its latest run.
  Verify: component — two installations; both rows show those values.
- AC-4 WHILE an installation is outdated, the CI tab SHALL show an "Outdated" badge on its row.
  Verify: component — one outdated installation → badge on that row only.
- AC-4a WHILE no installation is outdated, the CI tab SHALL disable "Update CI config" with a tooltip saying the
  config is current.
  Verify: component — none outdated → disabled with that title; one outdated → enabled.
- AC-5 WHEN the user presses "Update CI config", the CI tab SHALL show progress on the button, then each updated
  installation's PR URL as a link, or the server's error inline.
  Verify: component — mock update → links per installation; mock 502 → inline reason.
- AC-6 The "Fail CI on" selector SHALL offer Critical, Warning +, Never (values `critical`, `warning`, `never`) and
  SHALL save the agent's `ci_fail_on` on change.
  Verify: component — click "Warning +"; PUT `/agents/:id` body has `ci_fail_on: "warning"`.
- AC-6a WHILE the agent's `ci_fail_on` is `any` (set on the Config tab), the selector SHALL show no option selected and
  a note "Any — set on the Config tab".
  Verify: component — agent with `any` → no `aria-pressed=true`; note shown.
- AC-7 WHEN "Fail CI on" changes on an agent with installations, the CI tab SHALL show its installations outdated and
  the hint that the change reaches CI only after "Update CI config".
  Verify: component — change the selector; refetched installations show "Outdated" and the hint.
- AC-8 The CI tab SHALL show a table of the agent's CI runs under the installations, newest first, with the CI Runs
  columns minus Agent.
  Verify: component — three runs mocked; three rows by `ran_at` desc; no Agent column.

### Wizard (US-1 … US-4)

- AC-9 The wizard SHALL show steps Target, Preview, Configure, Install with `ExportWizardSteps`, "Back" on steps 2–4,
  "Continue" on steps 1–3 and "Install" on step 4.
  Verify: component — walk the steps; buttons per step.
- AC-10 The Target step SHALL show GitHub Actions selected and badged "recommended", and CircleCI, Jenkins and
  Generic CLI disabled with a "coming soon" badge.
  Verify: component — GitHub Actions `aria-pressed=true`; the other three disabled with the badge.
- AC-11 The Target step SHALL offer a select of the workspace's imported repositories, preselected with the active
  repository; "Continue" SHALL stay disabled until one is chosen.
  Verify: component — no active repo → Continue disabled; pick one → enabled.
- AC-12 WHEN the user enters Preview, the wizard SHALL request the preview and list every returned path under
  "FILES TO CREATE", the workflow selected.
  Verify: component — mock preview; every path listed; workflow contents shown.
- AC-13 The Preview step SHALL let the user edit an editable file in a monospace editor and mark it "edited"; the
  runner bundle SHALL show as read-only with its size from `size_bytes` (the preview sends it with `contents: ""`).
  Verify: component — type into the workflow → "edited"; runner row shows "read-only" and size, no editor.
- AC-14 WHILE the preview is loading, the Preview step SHALL show a loading state; IF it fails, THEN it SHALL show
  the server's error and "Retry", with "Continue" disabled.
  Verify: component — pending → loading text; 409 `runner_bundle_missing` → message + Retry.
- AC-15 The Configure step SHALL show the triggers `pull_request:opened` and `pull_request:synchronize` on and
  `pull_request:reopened` off by default, as toggle buttons, and SHALL refuse to turn off the last active trigger.
  Verify: component — defaults; clicking the only active trigger leaves it on.
- AC-16 The Configure step SHALL offer "Post results as" as one radio group: GitHub review (default, "recommended",
  hint that only it carries a verdict), PR comment, None (exit code only).
  Verify: component — radiogroup of three; GitHub review checked.
- AC-17 The Configure step SHALL show the merge-blocking hint: set "Fail CI on", then add a required status check in
  the repository's branch protection.
  Verify: component — hint text present.
- AC-18 WHEN Configure values change after the preview loaded, the wizard SHALL regenerate the unedited files.
  Verify: component — change post_as; preview request re-sent; unedited workflow updated.
- AC-18a IF the workflow was edited and Configure values changed, THEN the wizard SHALL ask "Keep my edit" or
  "Regenerate" before Install.
  Verify: component — edit, change post_as, go to Install → prompt; "Regenerate" drops the edit.
- AC-19 The Install step SHALL offer "Open a PR with these files" (recommended; names the repository, branch
  `devdigest/ci` and the file count) and a zip option labelled "Download files as a zip" (not the design's "Copy files as a zip").
  Verify: component — both options; PR option names repo, branch and count.
- AC-20 The Install step SHALL tell the user to add `OPENROUTER_API_KEY` as a repository Actions secret before the
  first run, and that the studio's GitHub token needs workflow write permission to open the PR.
  Verify: component — text names the secret and the permission.
- AC-21 WHEN the user presses "Install" with the PR option, the wizard SHALL disable the button, show progress, and on
  success show the PR URL as a link.
  Verify: component — mock export → link `href` equals `pr_url`; double click sends one POST.
- AC-22 IF the export fails, THEN the Install step SHALL show the server's reason and keep the zip option available.
  Verify: component — mock 502 `github_refused` → reason shown; zip enabled.
- AC-23 WHEN the user picks the zip option, the wizard SHALL download `devdigest-ci.zip`, the request carrying the edits.
  Verify: component — mock zip route; download triggered; body has the edited files.
- AC-24 IF the server answers `repo_has_other_agent`, THEN the wizard SHALL name the installed agent and disable Install.
  Verify: component — mock 409 → message with the agent name; Install disabled.
- AC-24a IF the server answers `secret_in_bundle`, THEN the wizard SHALL name the file and return to Preview with it selected.
  Verify: component — mock 422 → file name shown; Preview step with that file selected.
- AC-25 The Install step SHALL show "GitHub Action setup docs →" linking to
  `https://github.com/DanZhul/dev-digest/blob/main/docs/ci-export.md`.
  Verify: component — link `href` equals that URL and opens in a new tab.
- AC-26 WHEN the wizard closes by Escape or the close button, the CI tab SHALL return focus to the button
  that opened it; while open, the wizard SHALL be a `dialog` named "Export to CI".
  Verify: component — open, press Escape; dialog gone, focus on "Add to CI".
- AC-26a IF a file was edited, THEN the wizard SHALL ask for confirmation before closing.
  Verify: component — edit, press Escape; confirmation shown, dialog still open.

### CI Runs page (US-6)

- AC-27 The sidebar SHALL show "CI Runs" in the Global group linking to `/ci-runs`, with `aria-current` there.
  Verify: component — on `/ci-runs` the item has `aria-current="page"` (key `ci-runs`).
- AC-28 The CI Runs page SHALL list runs with columns Timestamp, Pull request (`#N`, and the title when the PR is
  imported), Repository, Agent, Verdict, Findings by severity, Cost, Duration, Status and "Actions ↗".
  Verify: component — one run; every column present.
- AC-29 The "Actions ↗" link SHALL open the job in a new tab and SHALL render only for URLs starting with
  `https://github.com/`.
  Verify: component — `target=_blank`, `rel` has `noopener`; a non-GitHub URL renders no link.
- AC-30 The CI Runs page SHALL show runs newest first.
  Verify: unit — helper orders three runs by `ran_at` desc.
- AC-31 The CI Runs page SHALL filter by period (7, 30, 90 days; default 7), agent, repository and status, kept in
  the URL query.
  Verify: component — choose agent; URL gets `agent=`; list request carries it.
- AC-32 WHILE the CI Runs page is open, it SHALL send an automatic refresh every 60 s and show "auto-refresh on".
  Verify: component — fake timers; one refresh POST at 60 s.
- AC-32a WHILE the browser tab is hidden, the CI Runs page SHALL send no automatic refresh.
  Verify: component — `document.hidden = true`; no refresh POST after 120 s.
- AC-33 WHEN the user presses "Refresh", the page SHALL send a manual refresh, show progress on the button, and show
  per-installation errors from the response inline.
  Verify: component — refresh with one error → error names the repository.
- AC-34 WHILE no CI run exists, the page SHALL show "No CI runs yet" with "Set up CI for an agent" linking to `/agents`.
  Verify: component — empty list → empty state and link.
- AC-35 WHILE filters hide every run, the page SHALL show "No runs match these filters" with "Clear filters".
  Verify: component — filtered empty → message; click clears the query.
- AC-36 The page SHALL show status (Completed / No findings / Failed) and verdict (Approve / Comment / Request
  changes) as separate cells, so a merge-blocking run never reads as Failed.
  Verify: component — run with verdict `request_changes` → status "Completed", verdict "Request changes".
- AC-37 A `failed` run SHALL show its reason (`no_artifact`, `invalid_artifact`) and "—" for verdict, findings, cost
  and duration.
  Verify: component — failed run → reason and four dashes.
- AC-38 WHEN the list is truncated, the page SHALL show "Showing the newest 200 runs — narrow the period".
  Verify: component — response `truncated: true` → note shown.

## Edge cases

- Query errors on the CI tab and CI Runs → inline error with Retry; mutations per AC-5, AC-22.
- Long PR title, repo or agent name → ellipsis, full text in `title`.
- PR not imported → `#N` only (AC-28). Deleted agent → agent "—".
- No GitHub token → export error (AC-22); zip still works.
- Repeated click on Install or Update → one request (AC-21, AC-5).
- Agent `ci_fail_on = any` → AC-6a.

## Non-functional

- Accessibility: target cards are `<button aria-pressed>`; post-as is a radiogroup; triggers are toggle buttons
  with `aria-pressed`; status and verdict carry text, not colour alone. Dialog focus: AC-26, AC-26a.
- Performance: CI Runs renders up to 200 rows without pagination (AC-38).
- Cost: no LLM call from any screen.

## Inputs (provenance)

- Installations, runs, preview files, PR URL, zip, refresh report — `[deterministic: server SPEC-06 routes]`
- Agent `ci_fail_on` — `[reused: agents PUT route]`
- Repository list — `[reused: repos hooks]`
- No `[new: LLM call]` input.

## Untrusted inputs

- PR title, branch, agent name: React text only, never HTML or Markdown.
- Actions URL: rendered only when it starts with `https://github.com/` (AC-29).
- Preview file contents: shown in a text editor, never rendered.

## Module interactions

- New: `/ci-runs` page; agent editor CI tab; wizard component; CI hooks in `src/lib/hooks/`; a `ci` messages
  namespace added to the test render providers (client INSIGHTS 2026-11-29).
- Sidebar entry: `src/vendor/ui/nav.ts`, a deliberate vendored change, key `ci-runs` (client INSIGHTS 2026-12-13).
- Contracts (client copy equal to the server copy): `CiPreview` (new), `CiExportInput`, `CiExport`,
  `CiInstallation` (extended), `CiRun` (extended), refresh report (new).
- Links: CI tab and CI Runs → Actions job; PR column → `/repos/:repoId/pulls/:number` when the PR is imported.

## Design review

| Item | Kind | Decision |
|---|---|---|
| No repository picker; Install names `acme/payments-api` | gap | accepted (Q14) → AC-11 |
| Preview before Configure | gap | accepted (Q19): ask keep/regenerate → AC-18, AC-18a |
| Preview without runner bundle | gap | accepted (Q6) → AC-13 |
| Non-GHA target cards | scope | accepted (Q1): disabled "coming soon" → AC-10 |
| Where the OpenRouter key comes from | gap | accepted (Q3) → AC-20 |
| Install progress, success, failure states | gap | accepted with Q3/Q8/Q12 answers → AC-21, AC-22, AC-24, AC-24a |
| "Copy files as a zip" wording | wording | accepted → AC-19 note |
| CI tab without run history | gap | accepted (Q18) → AC-8 |
| "Update CI config" without outdated state | gap | accepted (follows Q5, Q9, Q17) → AC-4, AC-4a, AC-7 |
| "Fail CI on" 3 vs 4 values | conflict | accepted (Q17) → AC-6, AC-6a |
| Repo row lacks workflow version | gap | accepted (Q5) → AC-3 |
| CI Runs columns: Source + Trace vs Repo + Verdict + Actions | conflict | accepted (Q16, Q20) → AC-28 |
| Status mixes runner failure and blocked merge | gap | accepted (follows the verdict column and Q10) → AC-36, AC-37 |
| More than 200 runs | limit | accepted (Q21) → AC-38 |
| "GitHub Action setup docs →" target | gap | accepted (Q22) → AC-25 |
| N11 Agent Performance | scope | accepted (Q11): out of scope |
| Filtered-empty state | gap | accepted → AC-35 |
| Wizard focus and Escape, close confirmation | UX | accepted → AC-26, AC-26a |
| Pause auto-refresh when hidden | UX | accepted → AC-32a |

## Traceability

| AC | User story | Source | Verify |
|---|---|---|---|
| AC-1 | US-5 | design `agent-ci`; `constants.ts:12` | component |
| AC-2 | US-1 | design CITab empty state | component |
| AC-3 | US-5 | request "статус і версія workflow"; Q5 | component |
| AC-4 | US-5 | Q5, Q9 | component |
| AC-4a | US-5 | Q9 | component |
| AC-5 | US-5 | Q9; design "Update CI config" | component |
| AC-6 | US-5 | request "Fail CI on"; Q17 | component |
| AC-6a | US-5 | Q17 edge: `any` | component |
| AC-7 | US-5 | Q17 | component |
| AC-8 | US-5 | request "історія CI-прогонів"; Q18 | component |
| AC-9 | US-1 | design wizard footer | component |
| AC-10 | US-1 | request Target; Q1 | component |
| AC-11 | US-1 | Q14, Q4b | component |
| AC-12 | US-2 | request Preview | component |
| AC-13 | US-2 | request "редагований"; Q6 | component |
| AC-14 | US-2 | edge: loading/error | component |
| AC-15 | US-3 | request triggers | component |
| AC-16 | US-3 | request "Post results as" | component |
| AC-17 | US-3 | request merge-blocking hint | component |
| AC-18 | US-2, US-3 | Q19 | component |
| AC-18a | US-2, US-3 | Q19 | component |
| AC-19 | US-4 | request Install | component |
| AC-20 | US-4 | Q3; GitHub workflow permission | component |
| AC-21 | US-4 | request "відкриває PR" | component |
| AC-22 | US-4 | request "zip як деградований шлях" | component |
| AC-23 | US-4 | request zip | component |
| AC-24 | US-4 | Q8 | component |
| AC-24a | US-4 | Q12 | component |
| AC-25 | US-4 | Q22 | component |
| AC-26 | US-1 | proposal: accessibility | component |
| AC-26a | US-2 | proposal: losing edits | component |
| AC-27 | US-6 | design sidebar | component |
| AC-28 | US-6 | request CI Runs columns; Q16, Q20 | component |
| AC-29 | US-6 | Q16; untrusted URL | component |
| AC-30 | US-6 | display order | unit |
| AC-31 | US-6 | design filter chips | component |
| AC-32 | US-6 | design "auto-refresh on"; Q2 | component |
| AC-32a | US-6 | proposal: rate limits | component |
| AC-33 | US-6 | design "Refresh" | component |
| AC-34 | US-6 | design `e-ci` | component |
| AC-35 | US-6 | proposal: filtered empty | component |
| AC-36 | US-6 | request "вердикт"; design Status | component |
| AC-37 | US-6 | server AC-32/AC-33 | component |
| AC-38 | US-6 | Q21 | component |

## [NEEDS CLARIFICATION]

- none. Q1–Q22 answered on 2026-12-20 (all recommendations accepted). The UX proposals (AC-19 wording,
  AC-26, AC-26a, AC-32a, AC-35) were accepted at approval.

## Changelog

- 2026-12-20 — created (draft), SPEC-06.
- 2026-12-20 — answers applied (Q1–Q22): markers removed; repo select, disabled non-GHA targets, read-only runner in
  Preview, keep/regenerate prompt, CI-run table on the tab, three-value selector with `any` note, Actions link,
  status vs verdict, 200-row cap, docs link; UX proposals marked [PROPOSED]. Still draft until approved.
- 2026-12-20 — approved by the user; all UX proposals accepted (AC-19 wording, AC-26, AC-26a, AC-32a, AC-35).
- 2026-12-20 — planner review fixes applied (user-accepted): AC-13 (runner shown from `size_bytes`, empty contents),
  AC-25 (docs link points to the fork's `docs/ci-export.md`).
- 2026-12-20 — implemented (plan docs/plans/m6-export-to-ci.md; final plan-verifier matrix: 0 open rows).
