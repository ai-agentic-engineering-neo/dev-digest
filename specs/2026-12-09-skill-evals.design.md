# Design: Skill Evals (D7, skill page "Evals" tab)

Transcribed from a pasted image; not the original. The source is one screenshot of the Skills page
with the skill `pr-quality-rubric` open on the "Evals" tab. The same screen is listed as D7 in
[2026-12-09-eval-pipeline.design.md](2026-12-09-eval-pipeline.design.md). Dark theme.

## Layout
Three columns: app sidebar (left), skills list (middle), skill detail panel (right).

### Top bar
- Breadcrumb: "Skills Lab > Skills".
- Search field "Search or jump to..." with the shortcut badge "⌘K".
- Icons: refresh, notifications bell, avatar "Y".

### App sidebar
- Logo "DevDigest".
- Repo switcher: "acme/payments-a…", sub-line "main · synced 2m ago".
- Group "WORKSPACE": "Pull Requests" (badge 7), "Onboarding Tour", "Project Context".
- Group "SKILLS LAB": "Skills" (active), "Agents", "Conventions", "Eval Dashboard".
- Group "GLOBAL": "Memory", "Multi-Agent Review", "Agent Performance", "CI Runs".
- Bottom: "Settings".

### Skills list (middle column)
- Title "Skills"; primary button "+ Add Skill" with a dropdown chevron.
- Search field "Search skills...".
- Skill cards, each with an icon, monospace name, enable toggle, one-line description (truncated
  with an ellipsis), a type tag, a source label, and a stats line:
  - `pr-quality-rubric` (selected, toggle on): "Rubric for evaluating overall PR quality …";
    tag "rubric"; "Manual"; "3 agents  71% pull  74% accept".
  - `no-then-chains` (on): "House rule: always use async/await inst…"; tag "convention";
    "Extracted"; "1 agent  34% pull  61% accept".
  - `secret-leakage-gate` (on): "Detects sk_live, service_role, and NEX…"; tag "security";
    "Community"; "1 agent  92% pull  88% accept".
  - `lethal-trifecta` (on): "Flags PRs combining private data acces…"; tag "security";
    "Community"; "1 agent  88% pull  83% accept".
  - `phantom-api-gate` (toggle off, card dimmed): "Detects imports of functions/modules t…";
    tag "security"; "Imported".
  - A further card is cut off at the bottom (the list scrolls).

### Skill detail panel (right column)
- Header: skill icon, monospace name `pr-quality-rubric`, badge "rubric" (blue), version badge
  "v5" with a commit icon; on the right, the outlined button "Run on evals" (play icon).
- Tabs: "Config", "Context", "Preview", "Evals" (active, underlined), "Stats", "Versions".
- Section header "Eval cases" with an amber badge "17 / 20 passing".
- Right of the header: the outlined button "Run all evals" (play icon) and the primary blue button
  "+ New eval case".
- Case list, one bordered row per case. Each row has:
  - a status icon on the left: green check circle = passed, red x circle = failed, small grey dot
    = never run;
  - a monospace case name;
  - a sub-line in grey;
  - a tag chip on the right;
  - three icons on the far right: run (play), edit (pencil), delete (trash).
- Rows, in order:

  | Status | Name | Sub-line | Tag |
  |---|---|---|---|
  | passed | `stripe-key-leak` | "expected 1 finding, got 1" | "CRITICAL · security" |
  | passed | `ssrf-webhook` | "expected 1 finding, got 1" | "CRITICAL · security" |
  | failed | `missing-retry-after` | "expected 1 finding, got 0" | "WARNING · bug" |
  | passed | `clean-refactor-no-flags` | "expected 0 findings, got 0" | "empty []" |
  | never run | `service-role-in-client` | "never run" | "CRITICAL · security" |

- Below the list: empty space. No metrics tiles, no run history, no pagination control.
- The badge says 20 cases while 5 rows are visible.
