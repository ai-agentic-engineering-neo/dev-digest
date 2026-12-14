# Design: Eval Pipeline

Transcribed from pasted images; not the original. The source was seven screenshots (D1–D7) pasted
into the chat and relayed as text. Exact texts are quoted as given; layout is described where it
was given. Colours and spacing were not described beyond what is stated.

## D1 — PR page, "Review runs" section
- Section "Review runs", grouped by run, newest first.
- Run header: agent icon, "Security Reviewer", verdict "request changes", "3 findings · 2 blockers",
  score 38, cost $0.001, timestamp, "trace" link, delete icon, collapse control.
- Verdict banner with a summary and a "PR SCORE" ring.
- Expanded finding card:
  - Title "Hardcoded Stripe secret key in commit"
  - Category "security", location `src/config.ts:12`, "98% conf"
  - Explanation text
  - "SUGGESTED FIX" block
  - Action row: "Accept", "Dismiss", "Learn", **"Turn into eval case"** (flask icon, highlighted as
    the new button), "Reply to author".
- Collapsed findings:
  - "Lethal trifecta: untrusted input reaches exfil path" — `src/api/public/webhooks.ts:61-74` — 79%
  - "Retry-After header omitted on 429" — category bug — `src/middleware/ratelimit.ts:52` — 81%

## D2 — Eval Dashboard page
- Sidebar, group "SKILLS LAB": "Skills", "Agents", "Conventions", **"Eval Dashboard"** (gauge icon,
  new item).
- Breadcrumb: "Skills Lab > Eval Dashboard".
- Title "Eval Dashboard"; subtitle "Regression harness across all reviewer agents · pick an agent to
  see its runs".
- Primary button: "Run all agents".
- Section "AGENTS": one card per agent:
  - agent name, model chip ("gpt-4.1")
  - "Last run v7 · 2026-05-29 09:14 · 17/20 pass"
  - sparkline
  - "RECALL 82%", "PREC 91%", "CITE 95%"
  - chevron linking to the agent detail page
- Section "RECENT EVAL RUNS · ALL AGENTS": rows with agent name, timestamp, version link ("v7"),
  recall bar + %, precision bar + %, citation bar + %, pass count ("17/20").

## D3 — Agent eval detail page
- Breadcrumb: "Skills Lab > Eval Dashboard > Security Reviewer"; back link "All agents".
- Title: agent name with model chip; subtitle "Regression harness · 5 runs on the 20-trace gold set".
- Controls: agent dropdown, date range "30 days", primary button "Run eval".
- Warning banner: "Precision dipped 2pts on v7 — a new false positive slipped in. Recall and
  citation both up."
- Three KPI tiles, each with a sparkline and a delta vs the previous run:
  - "RECALL" 82% ↑0.04
  - "PRECISION" 91% ↓0.02 (delta in red)
  - "CITATION ACCURACY" 95% ↑0.01
- "METRIC TREND": line chart, y axis 0.6–1.0, lines Recall / Precision / Citation.
- "RECENT RUNS" table:
  - row checkboxes, "2 selected" indicator, button "Compare"
  - columns: Ran at, Version, Recall, Precision, Citation (bars + %), Pass ("17/20"), Cost ("$0.23")

## D4 — Compare modal
- Title "Compare runs · v6 → v7"; subtitle "Old prompt vs new — metric deltas and prompt diff on the
  20-trace gold set".
- Four tiles, old → new with delta:
  - Recall 78% → 82% ▲4pt
  - Precision 93% → 91% ▼2pt
  - Citation 94% → 95% ▲1pt
  - Cost 0.21 → 0.23 ▲0.02
- "SYSTEM PROMPT DIFF" with legend "v6 (old)" / "v7 (new)"; the added line "Flag unused imports as
  suggestions." is highlighted.
- Buttons: "Close", "Promote v7".

## D5 — Agents page, AgentEditor tab "Evals"
- Tabs: Config, Skills, Context, **Evals**, Stats, CI.
- "EVAL METRICS" header with link "View full dashboard →".
- Tiles: "Recall" 82% ▲4pt, "Precision" 91% ▼2pt, "Citation accuracy" 95% ▲1pt, "Traces passed"
  17/20.
- "Eval cases" header with badge "3 / 5 passing", buttons "Run all evals" and "+ New eval case".
- Case rows: status icon (pass / fail / never run), monospace name, "expected N finding(s), got M",
  tag (severity · category, or "empty []" for a no-findings case), per-row icons Run, Edit, Delete.
- Example rows:
  - `stripe-key-leak` — pass — "CRITICAL · security"
  - `ssrf-webhook` — pass
  - `missing-retry-after` — fail — "expected 1 got 0" — "WARNING · bug"
  - `clean-refactor-no-flags` — pass — "empty []" — "expected 0 got 0"
  - `service-role-in-client` — "never run"

## D6 — Case editor modal
- Title "Eval case · stripe-key-leak"; subtitle "Security Reviewer · simulate a PR and assert the
  expected output".
- Left column:
  - "Name*" field
  - "Input" with tabs "Diff" / "Files" / "PR meta"
  - The diff shows hunk `@@ -10,6 +10,7 @@` in `src/config.ts` adding `stripeKey: "sk_live_…"`.
- Right column:
  - "Expected output" JSON editor with a "valid JSON" badge and a "+ Finding skeleton" button
  - JSON is an array of objects `{severity, category, title, file, start_line}`
  - Result box: "Last run passed · expected 1 finding, got 1 · 1.8s · $0.02"
- Footer: toggle "Run on save", "Cancel", "Run case", "Save".

## D7 — Skills page, skill Evals tab
- Skill `pr-quality-rubric`, badges "rubric", "v5".
- Tabs: Config, Context, Preview, Evals, Stats, Versions; button "Run on evals".
- Evals tab: "Eval cases 17/20 passing", same list layout as D5.
