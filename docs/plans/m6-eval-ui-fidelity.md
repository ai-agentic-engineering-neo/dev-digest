# Development Plan: Eval UI — match the L06 mockups (M6 follow-up)

- Specs: SPEC-04 — [client](../../client/specs/M6-eval-pipeline.md) (no AC changes; this is visual fidelity)
- Packages: client only. No server, contract, route or hook-signature change.
- Execution mode: multi-agent — lane A runs S1 first alone, then lane A (S2 S3) and lane B (S4 S5 S6) in parallel.
- Status: implemented — 2026-12-13 (approved in chat the same day)
- Branch: `feat/l06-eval-pipeline` (PR #27). Deadline 2026-12-13 23:45 EET.

## Why

The six screens work but do not look like the homework mockups: flat one-line rows, small plain-text metrics,
plain tables. The spec listed which elements exist, not how they look; nobody compared screenshots. This plan
brings layout, hierarchy and colour to the mockups while keeping every behaviour and every AC.

## Mockups (open them with the Read tool — they are images)

`/private/tmp/claude-501/s/838753560519/scratchpad/l06-mockups/`

| # | File | Screen |
|---|------|--------|
| 1 | `1-finding-card-turn-into-eval-case.png` | FindingCard action row |
| 2 | `2-eval-dashboard.png` | `/evals` |
| 3 | `3-agent-runs-history.png` | `/evals/[agentId]` |
| 4 | `4-compare-runs-modal.png` | Compare modal |
| 5 | `5-agent-editor-evals-tab.png` | AgentEditor → Evals tab |
| 6 | `6-eval-case-editor.png` | Eval case editor modal |

## Rules for every step

- Keep behaviour: same hooks, same mutations, same disabled/empty/error/loading states, same a11y roles and
  labels that tests query. Every client spec AC must still hold. Do not remove an element an AC requires; restyle
  it (e.g. keep "invalid citations" as a sub-line under the citation tile rather than dropping it).
- Follow `frontend-architecture`: no top-level constants or helpers in `.tsx`, all text in
  `client/messages/en/eval.json`, styles in the folder's `styles.ts`, rules/formatting in `helpers.ts` with tests.
  Use `@devdigest/ui` primitives and its colour tokens (read `client/src/vendor/ui/README.md`); do not edit
  `client/src/vendor/**`.
- Metric colours as in the mockups: recall = blue (accent), precision = green, citation = amber/orange. Put this
  map once in `client/src/lib/eval-metrics.ts`.
- Visible label for the grounding metric becomes "Cite" (short) / "Citation accuracy" (long), as in the mockups;
  the contract field stays `grounding_pass_rate`. Update tests that assert the old text.
- Dates: `YYYY-MM-DD HH:mm` in mono, as in the mockups. Version as accent-coloured `vN`.
- Runs of scope `case` / `sensitivity` keep a small scope badge wherever runs are listed (dashboard included), so a
  reader can tell them from suite runs.
- Checks: `scripts/check.sh client` (typecheck, lint, deps, test). No e2e in the lanes; the main session runs it.

## Steps

### S1. Shared eval visuals + Eval Dashboard (mockup 2)
- Lane: A — Agent: implementer — runs alone, before S2–S6
- Files: `client/src/components/eval-runs/*` (new shared pieces), `client/src/lib/eval-metrics.ts`,
  `client/src/app/evals/_components/EvalDashboard/*`, `client/messages/en/eval.json`
- Do:
  - Shared, in `components/eval-runs/` and exported from its `index.ts`: `MetricBar` (thin coloured bar 0–100% +
    mono percent, `—` when null), `MetricTile` (uppercase small label, big coloured value, optional delta chip
    ▲/▼ green/red in points, optional sparkline, optional sub-line), `SectionTitle` (icon + uppercase
    letter-spaced muted title, optional right slot). Lane B uses these; only lane A edits them.
  - Dashboard: title + subtitle "Regression harness across all reviewer agents · pick an agent to see its runs";
    "Run all agents" primary button right. Section "AGENTS" (icon). Each agent is a card: icon tile, name, mono model
    chip, sub-line "Last run vN · date · X/Y pass" (or "No suite run yet"), sparkline, three big coloured metrics
    RECALL / PREC / CITE with small uppercase labels, chevron right; whole card links to `/evals/[agentId]`.
    Section "RECENT EVAL RUNS · ALL AGENTS": a bordered list without a header row — agent name (bold), mono
    date-time, accent `vN` (+ scope badge if not suite, status badge only if not `done`), three `MetricBar`s,
    bold pass `X/Y`.
- Check: `scripts/check.sh client -- EvalDashboard eval-runs eval-metrics`

### S2. Agent eval page (mockup 3) + RunsTable
- Lane: A — after S1
- Files: `client/src/app/evals/[agentId]/_components/AgentEvalView/*`, `client/src/components/eval-runs/RunsTable*`,
  `.../constants.ts`, `.../styles.ts`, `client/messages/en/eval.json`
- Do: "← All agents" link; title + model chip, sub-line "Regression harness · N runs on the M-case set"; right:
  agent select, range select, primary "Run eval". Regression alert as an amber banner with warning icon. Three
  `MetricTile`s (Recall / Precision / Citation accuracy) with sparkline and delta. "METRIC TREND" panel: line chart
  with legend (Recall blue, Precision green, Citation amber); keep the empty-state text when < 2 points.
  "RECENT RUNS" `SectionTitle` with "N selected" and the Compare button on the right. RunsTable: checkbox, mono
  date-time, accent version (+ scope badge), `MetricBar` for recall / precision / citation, bold pass, cost; keep
  status (badge only when not `done`), model, cases-set and invalid-citations data available (they may move into a
  row tooltip/`title` or a narrower muted column, but stay in the DOM if a test or AC needs them).
- Check: `scripts/check.sh client -- AgentEvalView RunsTable`

### S3. Compare modal (mockup 4)
- Lane: A — after S2
- Files: `client/src/components/eval-runs/CompareModal*`, `MetricStat.tsx`, `styles.ts`, `client/messages/en/eval.json`
- Do: title "Compare runs · vA → vB", subtitle line. Four tiles RECALL / PRECISION / CITATION / COST: muted old
  value → big coloured new value + delta chip. "SYSTEM PROMPT DIFF" section title with legend (old / new swatches)
  and a mono diff block: removed lines red-tinted, added lines green-tinted. Footer: "Close" secondary, "Promote vN"
  primary with icon. Keep existing promote/disabled logic.
- Check: `scripts/check.sh client -- CompareModal`

### S4. AgentEditor Evals tab (mockup 5)
- Lane: B — after S1; uses S1's shared pieces, does not edit `components/eval-runs/*`
- Files: `client/src/app/agents/[id]/_components/AgentEditor/_components/EvalsTab/*`, `client/messages/en/eval.json`
  (only keys under its own namespace)
- Do: "EVAL METRICS" `SectionTitle` with "View full dashboard →" on the right. Four `MetricTile`s: RECALL,
  PRECISION, CITATION ACCURACY (invalid citations as its sub-line), TRACES PASSED `X/Y`; deltas where available.
  "Eval cases" heading + chip "X / N passing"; right: "Run all evals" secondary, "+ New eval case" primary. Each
  case row: status icon (green check pass / red x fail / muted dot never run or error), mono name, sub-line
  "expected N finding(s), got M" (or "never run"), right: chip "SEVERITY · category" or kind chip for
  must_not_flag ("must not flag"), then icon buttons run / edit / delete. Keep the runs list below if an AC needs it.
- Check: `scripts/check.sh client -- EvalsTab`

### S5. Eval case editor modal (mockup 6)
- Lane: B — after S4
- Files: `client/src/components/eval-case-editor/*`, `client/messages/en/eval.json` (its own keys)
- Do: header "Eval case · <name>" + sub-line "<Agent> · simulate a PR and assert the expected output", close x.
  Two columns: left — Name* input, "Input" with tabs Diff / Files / PR meta, diff in mono with `+` lines
  green-tinted and `-` lines red-tinted (a preview under/over the textarea is fine); right — "Expected output"
  with a green "valid JSON" / red "invalid JSON" chip and "+ Finding skeleton" button, mono editor, last-run
  block (green when passed, red when failed: "Last run passed · expected N finding, got M · duration · cost").
  Footer: "Run on save" toggle left; Cancel, "Run case" (play icon), primary "Save" (check icon) right.
- Check: `scripts/check.sh client -- eval-case-editor`

### S6. FindingCard action (mockup 1)
- Lane: B — after S5
- Files: `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingCard/*`
- Do: "Turn into eval case" uses the `FlaskConical` icon, `secondary` look like Accept. Keep the triage-first
  disabled rule and hint.
- Check: `scripts/check.sh client -- FindingCard`
