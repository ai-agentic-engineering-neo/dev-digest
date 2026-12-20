# Spec: PR Brief — PR Why + Risk Brief (client) | Spec ID: SPEC-03 | Status: approved

Supersedes: none
Milestone: M5 · Related specs: [server](../../server/specs/M5-pr-brief.md); sits above the cards of
[M3 intent](M3-intent-layer.md) and [M4 blast radius](M4-blast-radius.md) and links into [M3 smart diff](M3-smart-diff.md)
Design: `pr-brief/screen_pr_detail.jsx` (`BriefCard`, `BriefEmpty`, `BriefSkeleton`, `RiskPillRow`,
`ReviewFocusBlock`, `ScreenPRDetail.goto` + toast) and `pr-brief/data.jsx` (`RISKS`, `REVIEW_FOCUS`), session prototype

Written by the `spec-creator` agent (rules: [`.claude/agents/spec-creator.md`](../../.claude/agents/spec-creator.md)).
Status moves draft → approved (by the user, with no open clarification left) → implemented.
A spec describes behaviour and limits, not implementation. One to three pages.

## Problem and why

The Overview tab shows the intent and the blast radius as separate cards, but nothing tells the reviewer in one place
what the PR does, what is risky and which lines to read first. The PR Brief block adds that, generated on demand and
shown instantly on later visits.

## Goals / Non-goals

- Goal: Overview has a PR Brief block above the existing Intent and Blast radius cards: Generate when none, then
  summary, Risk areas and Review focus, or an explicit note on what data was missing.
- Goal: a focus item (and, P3, a risk) opens Files changed on its file through the URL, and (P2) scrolls to the line.
- Goal: reload shows the stored brief with no generation; Refresh regenerates; a new commit marks it out of date.
- Priority tags: each AC is tagged P1 (mentor must-have), P2 or P3 (optional polish). A plain list layout satisfies P1.
- Non-goal: the Prior PRs accordion of the design (M4 P3).
- Non-goal: merging Intent and Blast radius into the brief card as the design does; the existing cards stay.
- Non-goal: editing, sharing or exporting the brief; choosing specs from the Overview.
- Non-goal: a progress stream during generation; cancelling a generation; Markdown in model text.

## User stories

- US-1 As a reviewer, I want to generate a brief from the Overview, so that I get context in one click.
- US-2 As a reviewer, I want to see risks with their files and a reading order, so that I know where to start.
- US-3 As a reviewer, I want to jump from the brief into the diff, so that I read the cited lines at once.
- US-4 As a reviewer, I want the brief to come back instantly and tell me when it is out of date, so that I trust it.

## Acceptance criteria (EARS)

Layout, empty and generate

- AC-1 [P1] The Overview tab SHALL lay the PR Brief out as in the design: the PR Brief heading and its top block
  (the "No brief yet" card, or the verdict banner or summary) above the Intent and Blast radius cards; the brief's
  Risk areas inside the Intent card, under the intent; Review focus below both cards.
  Verify: component — Overview render; brief heading precedes both card headings in DOM order.
- AC-2 [P1] WHILE the brief route returns no brief, the PR Brief block SHALL show "No brief yet" and a Generate brief
  button.
  Verify: component — `mockApi` GET → `{ brief: null }`; button visible.
- AC-3 [P1] WHEN Generate brief is clicked, the PR Brief block SHALL send one `POST /pulls/:id/brief`.
  Verify: component — click; `mockApi` records one POST.
- AC-4 [P1] WHILE a generation is in flight, the PR Brief block SHALL disable Generate and Refresh and show a progress
  label.
  Verify: component — unresolved POST; button disabled, label shown.
- AC-5 [P3] WHILE a first generation is in flight, the PR Brief block SHALL show a skeleton.
  Verify: component — no brief, unresolved POST; skeleton present.
- AC-6 [P2] WHILE a refresh is in flight, the PR Brief block SHALL keep the previous brief visible, dimmed, with the
  progress label.
  Verify: component — brief shown, unresolved POST; old summary visible with the dimmed style and label.

Ready

- AC-7 [P1] WHEN a brief is loaded, the PR Brief block SHALL show its summary, a Risk areas list and a Review focus
  list.
  Verify: component — fixture brief; three sections with their texts.
- AC-8 [P1] The PR Brief block SHALL show each risk's title and its first file reference.
  Verify: component — two risks; titles and `src/a.ts:12-18` visible.
- AC-9 [P1] The PR Brief block SHALL show each review-focus item as `file:line` and its reason, in the order received.
  Verify: component — three items; DOM order equals fixture order.
- AC-10 [P1] IF the brief has no risks, THEN the PR Brief block SHALL show "No notable risks flagged."
  Verify: component — `risks: []`; text visible.
- AC-11 [P2] IF the brief has no review-focus items, THEN the PR Brief block SHALL show a message that no reading order
  is available and point to Files changed.
  Verify: component — `review_focus: []`; message visible.
- AC-12 [P1] WHEN the brief lists missing or trimmed inputs, the PR Brief block SHALL show a note naming each input and
  its reason (e.g. "Generated without blast radius: repository not indexed"), worded from the fixed values of server
  AC-8 (`missing`) and AC-22 (`trimmed`); `blast:index_partial` and `blast:caller_limit` are worded as partial blast
  radius ("Blast radius partial: …"), and a value outside those lists gets a generic phrase instead of an error.
  Verify: component — `missing: ['intent:not_computed', 'blast:caller_limit', 'x:unknown']`, `trimmed: ['specs']`;
  "Generated without intent", "Blast radius partial", the generic phrase and the specs-trimmed phrase all visible.
- AC-13 [P1] WHILE a brief is shown, the Intent card SHALL NOT show its risk-area chips.
  Verify: component — Overview with intent risk areas and a brief: chips absent; without a brief: chips present.

Navigation

- AC-14 [P1] WHEN a review-focus item is clicked, the PR page SHALL set the URL to `?tab=diff&file=<path>&line=<n>`.
  Verify: component — click; router receives that query.
- AC-15 [P1] WHEN Files changed opens with a `file` param, the diff SHALL show that file expanded, including a file in
  a collapsed role group.
  Verify: component — `file` in a docs-group file; its card is expanded; e2e — seeded #483 focus click opens the file.
- AC-16 [P2] WHEN Files changed opens with a `line` param that is rendered, the diff SHALL scroll that line into view
  and mark it.
  Verify: e2e — seeded #483 focus item; target line visible with the marker.
- AC-17 [P2] IF the `line` param is not rendered, THEN the diff SHALL scroll to the file header.
  Verify: component — line outside hunks; `scrollIntoView` called on the file header.
- AC-18 [P3] WHEN a risk is clicked, the PR page SHALL open Files changed on the risk's first file reference, with its
  line when the reference has one.
  Verify: component — click `src/a.ts:12-18`; `file=src/a.ts&line=12`; `package.json` → no `line`.
- AC-19 [P3] IF the clicked file is not among this PR's diff files, THEN the PR page SHALL stay on Overview and show a
  toast "File not in this PR's diff".
  Verify: component — risk citing a blast-only file; toast text; tab unchanged.

Persistence, refresh, staleness, errors

- AC-20 [P1] WHEN the PR page loads with a stored brief, the PR Brief block SHALL show it after one `GET` and no
  `POST`.
  Verify: component — `mockApi` GET → brief; no POST recorded; e2e — seeded #483 brief visible after reload.
- AC-21 [P1] WHEN Refresh in the PR Brief block header is clicked, the block SHALL send one `POST` and replace the
  shown brief with the response.
  Verify: component — click; new summary replaces old.
- AC-22 [P2] WHILE the route reports `stale: true`, the PR Brief block SHALL show "Out of date — new commits since
  this brief" next to Refresh.
  Verify: component — `stale: true`; note visible.
- AC-23 [P1] IF a generation fails, THEN the PR Brief block SHALL show the error reason with a Retry button and keep
  any previous brief visible.
  Verify: component — POST → `ApiErrorReply(502)`; reason, Retry, old summary visible; no second global toast.
- AC-24 [P1] IF the generation answers 409 `not_configured`, THEN the PR Brief block SHALL say the Risk Brief model has
  no API key and link to Settings → Models.
  Verify: component — POST → 409; link `href` to the models settings.

Polish and rules

- AC-25 [P3] WHERE the PR has a review with a verdict, the PR Brief block SHALL show `VerdictBanner` with the newest
  such review's verdict and PR score and the brief summary as its text, without that review's own summary.
  Verify: component — two reviews; banner shows the newer verdict and score; review summary text absent.
- AC-26 [P3] WHEN a risk's expand control is activated, the PR Brief block SHALL show the risk's explanation and set
  `aria-expanded="true"` on the control.
  Verify: component — click; explanation visible; attribute set.
- AC-27 [P3] The PR Brief block SHALL colour each risk icon by severity from the `SEV` tokens of `@devdigest/ui` and
  pick the icon by risk kind (the intent risk kinds).
  Verify: component — `high` risk icon has the critical token colour; kind `dependency` gets its icon.
- AC-28 [P1] The PR Brief block SHALL render model text (summary, titles, explanations, reasons, paths) as plain text.
  Verify: component — summary `<img src=x>` and `**bold**` shown literally; no `img` or `strong` element.
- AC-29 [P1] The PR Brief block SHALL take every label from `messages/en/brief.json`.
  Verify: component — render with test messages; the folder's JSX has no English literal (frontend-architecture check).
- AC-30 [P1] Every review-focus item and risk SHALL be a button reachable by keyboard, with an accessible name naming
  the file and line it opens.
  Verify: component — `getByRole('button', { name: /src\/a.ts line 12/ })`.

## Edge cases

- No brief → AC-2; generating → AC-4, AC-5; refreshing → AC-6; failure → AC-23; no key → AC-24; out of date → AC-22.
- Intent / blast / specs missing → AC-12. No risks → AC-10. No focus item survived → AC-11.
- Focus file in a collapsed group (docs, boilerplate) → AC-15; line outside hunks → AC-17; blast-only file → AC-19.
- Long summary or many items: server clamps (server AC-33); the block wraps text, no truncation.
- Navigating away during a generation: the server still saves; the block shows it on return (AC-20).
- Two tabs click Generate: the server answers both with one call (server AC-9).
- A shared or reloaded `?tab=diff&file=&line=` URL opens the same place (AC-14, AC-15).

## Non-functional

- Accessibility: AC-26, AC-30; focus returns to the Refresh/Generate button after a generation ends; severity is
  carried by an accessible label, not by colour alone.
- Performance: the stored brief renders from one `GET`, beside the existing intent and blast queries (AC-20).
- Security: model and PR text is never rendered as HTML or Markdown (AC-28).

## Inputs (provenance)

- Brief `[reused: server SPEC-03 routes; the 1 LLM call is server-side]`.
- Intent and Blast radius cards `[reused: M3 intent, M4 blast — existing hooks, live data]`.
- Verdict and score `[reused: newest review via the existing reviews hook]`.
- Diff file set for AC-19 `[deterministic: PR detail files]`.

## Untrusted inputs

Summary, risk titles/explanations, focus reasons and file paths are model output over PR text: rendered as plain text
(AC-28), never as HTML, Markdown or outside links. File paths only drive in-app navigation through URL params.

## Module interactions

- New hooks for `GET`/`POST /pulls/:id/brief` in `src/lib/hooks/`; the POST renders its own error
  (`meta.errorUi: "inline"`, client INSIGHTS 2026-11-28).
- Overview tab gains the PR Brief block above `IntentCard` and `BlastRadiusCard`; `IntentCard` hides its risk chips
  while a brief is shown.
- Files changed reads `file` and `line` URL params.
- Contract `PrBrief` from `@devdigest/shared` — client copy changed together with the server copy (server spec).

### Code facts the plan must handle (found while writing this spec)

- Files changed has no deep link: the page keeps only `?tab` (and `?trace`) in the URL
  (`src/app/repos/[repoId]/pulls/[number]/page.tsx:75`), and `DiffTab` takes no file or line; smart diff collapses
  the docs and boilerplate groups by default, so AC-15 must open a collapsed group.
- `messages/en/brief.json` has `unavailable` / `unavailableHint` ("Run a review or open the PR to compute it"), which
  contradicts the explicit Generate flow; replace or stop using them. Keys for summary, review focus, generate,
  generating, regenerate, stale, missing reasons, not-configured, empty focus and "File not in this PR's diff" are
  missing.
- `brief` is not in the test `MESSAGES` list of `src/test/render.tsx`, so a component test of the block fails with
  missing-message errors until it is added (client INSIGHTS 2026-11-29).
- `VerdictBanner` takes `verdict, summary, score, findingsCount, blockers` and has no regenerate control; the design's
  `onRegenerate` does not exist, hence Refresh in the block header (AC-21, AC-25).
- e2e: the seeded brief is on demo PR #483 (server AC-39), because PR #482's seeded files have no `patch`
  (e2e INSIGHTS 2026-11-29); a flow must not change #482's reviews.

## Design review

| Gap / proposal | Decision |
|---|---|
| G1 No place for the brief summary; the design shows only the review banner's summary | accepted: summary below the banner, review summary hidden (AC-7, AC-25; answer 15) |
| G2 Refresh lives on `VerdictBanner`; no banner without a review | accepted: Refresh in the block header (AC-21; answer 15) |
| G3 Stale state not drawn | accepted (AC-22; answer 4) |
| G4 Error and not-configured states not drawn | accepted (AC-23, AC-24; answer 18) |
| G5 Missing-data note not drawn | accepted (AC-12) |
| G6 Risk `file_refs` like `path:12-18` plus separate `anchor`; `package.json` risk has no line | accepted: refs only, first is the target (AC-18; answer 8) |
| G7 Design risk kinds differ from the intent risk kinds | accepted: intent kinds (AC-27; server AC-33) |
| G8 Brief card absorbs Intent and Blast; intent card has risk chips | accepted: block above the cards (AC-1; answer 13), chips hidden (AC-13; answer 11) |
| G9 Explanation rendered with `mdLite` (Markdown) | rejected: plain text (AC-28; answer 17) |
| G10 Nothing for a line outside the rendered hunks | accepted (AC-17) |
| G11 Empty review focus hides the block silently | accepted: message (AC-11; answer 20) |
| G12 Prior PRs accordion | rejected — non-goal (M4 P3) |
| P1 Jump target in the URL so Back and reload work | accepted (AC-14; answer 14) |
| P2 Keyboard access and accessible names on jump buttons | accepted (AC-30) |
| P3 Keep the old brief dimmed during refresh | accepted (AC-6; answer 16) |

## Traceability

| AC | User story | Source | Verify |
|---|---|---|---|
| AC-1 | US-2 | answer 13; G8 | component |
| AC-2 | US-1 | design `BriefEmpty`; P1 | component |
| AC-3 | US-1 | flow step 2 | component |
| AC-4 | US-1 | edge: double click | component |
| AC-5 | US-1 | design `BriefSkeleton`; P3 | component |
| AC-6 | US-4 | answer 16 | component |
| AC-7 | US-2 | P1 sections | component |
| AC-8 | US-2 | P1 every risk title + file | component |
| AC-9 | US-2 | P1 focus `file:line` + reason; design `ReviewFocusBlock` | component |
| AC-10 | US-2 | existing key `noRisks` | component |
| AC-11 | US-3 | answer 20; G11 | component |
| AC-12 | US-4 | P1 explicit missing note; G5 | component |
| AC-13 | US-2 | answer 11 | component |
| AC-14 | US-3 | P1 click opens Files changed; answer 14 | component |
| AC-15 | US-3 | P1; collapsed groups (M3 smart diff) | component, e2e |
| AC-16 | US-3 | P2 scroll to line | e2e |
| AC-17 | US-3 | G10 | component |
| AC-18 | US-3 | P3 risk click; answer 8 | component |
| AC-19 | US-3 | P3 toast; design `goto` | component |
| AC-20 | US-4 | P1 reload; answer 19 | component, e2e |
| AC-21 | US-4 | P1 refresh; answer 15 | component |
| AC-22 | US-4 | P2 SHA; answer 4 | component |
| AC-23 | US-1 | G4 | component |
| AC-24 | US-1 | answer 18 | component |
| AC-25 | US-2 | P3 `VerdictBanner`; answer 15 | component |
| AC-26 | US-2 | P3 expand | component |
| AC-27 | US-2 | P3 severity colour; client INSIGHTS 2026-11-22 (`SEV` tokens) | component |
| AC-28 | US-2 | answer 17; security | component |
| AC-29 | US-1 | P3 labels from `brief.json` | component |
| AC-30 | US-3 | proposal P2 | component |

## [NEEDS CLARIFICATION]

- none — all 20 questions answered on 2026-12-06 (recommended option each). Client decisions: Q11 chips hidden
  (AC-13); Q13 block above the cards (AC-1); Q14 URL params (AC-14); Q15 newest review banner, Refresh in header
  (AC-21, AC-25); Q16 old brief dimmed (AC-6); Q17 plain text (AC-28); Q19 seeded brief on #483 for e2e (AC-15,
  AC-16, AC-20); Q20 empty-focus message (AC-11). Server decisions are listed in the server spec.

## Changelog

- 2026-12-06 — created (draft, first pass with open questions).
- 2026-12-06 — applied the user's 20 answers; markers removed; ACs renumbered (30); code facts for the planner added;
  awaiting approval.
- 2026-12-06 — approved by the user ("ок, запускай implementation-planner").
- 2026-12-06 — amendments from the implementation-planner's review, decided by the user: AC-12 words the pinned
  `missing`/`trimmed` values (server AC-8, AC-22), partial blast reasons as "partial", unknown values generically. No
  AC renumbered.
- 2026-12-06 — layout changed to the design at the user's request ("сделай раскладку точно как в макете"), replacing the earlier "block above the cards" answer: AC-1 reworded (risk areas inside the Intent card, Review focus below the cards, a centred "No brief yet" card), AC-25 reworded (the banner carries the brief summary). Refresh stays in the section header: the real `VerdictBanner` has no refresh control.
