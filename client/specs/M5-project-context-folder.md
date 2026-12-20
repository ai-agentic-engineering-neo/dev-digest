# Spec: Project Context Folder (client) | Spec ID: SPEC-01 | Status: approved

Supersedes: none
Superseded by: [SPEC-02](M5-project-context-page.md) (draft) — the non-goals "standalone Project Context page and a sidebar item" and "Used by N agents" (D1 read-only part only — Edit, add, folder, upload, coverage and chunks stay out; D8)
Milestone: M5 · Related specs: [server](../../server/specs/M5-project-context-folder.md), [reviewer-core](../../reviewer-core/specs/M5-project-context-folder.md)
Design: four PNGs from the request session: `3.png` Project Context page, `4.png` agent editor Context tab,
`5.png` skill editor Context tab, `6.png` run trace drawer

Written by the `spec-creator` agent (rules: [`.claude/agents/spec-creator.md`](../../.claude/agents/spec-creator.md)).
Status moves draft → approved (by the user, with no open clarification left) → implemented.
A spec describes behaviour and limits, not implementation. One to three pages.

## Problem and why

A user cannot attach project documents to an agent or a skill. The agent editor has only Config and Skills tabs
(`client/src/app/agents/[id]/constants.ts:13`); the skill editor's Context tab is a placeholder "arrives in M5"
(`client/src/app/skills/_components/SkillDetail/constants.ts:8`). The trace drawer already shows a "Specs read"
row and a project-context prompt block, both always empty.

## Goals / Non-goals

- Goal: Context tabs in the agent and skill editors that attach documents of the active repository, with filter,
  preview, order and token cost; the trace drawer shows per-document tokens and status.
- Non-goal: the standalone Project Context page (`3.png`: Edit, add, folder, upload, coverage ring, chunks) and a
  sidebar item for it.
- Non-goal: automatic document suggestions; "Used by N agents" (deferred).

## User stories

- US-1 As an agent author, I want to tick documents of the repository in the agent editor, so that the agent uses them.
- US-2 As a skill author, I want to attach documents to a skill, so that every agent using it inherits them.
- US-3 As an author, I want to preview a document and see its token cost, so that I attach only what pays off.
- US-4 As a user reading a run, I want to see which documents were read or left out, so that I can debug a review.

## Acceptance criteria (EARS)

Agent editor

- AC-1 The agent editor SHALL show a Context tab as the third tab, after Skills, opened by `?tab=context`.
  Verify: component — render with `?tab=context`; tab selected, panel visible.
- AC-2 WHEN the Context tab loads, the agent editor SHALL list the active repository's documents, each row with a
  checkbox, file name, root directory, type badge, token count and a Preview button.
  Verify: component — `mockApi` two documents; two rows with all parts.
- AC-3 The Context tab SHALL name the repository whose documents it shows.
  Verify: component — active repo `acme/payments-api`; name visible in the tab.
- AC-4 The Context tab SHALL show "N of M attached" in its header.
  Verify: component — 2 attached of 7; text present.
- AC-5 WHEN the user types in the filter, the Context tab SHALL show only rows whose path or title contains the
  text, ignoring case.
  Verify: unit (helpers) + component — "perf" leaves one row.
- AC-6 WHEN the user toggles a checkbox, the Context tab SHALL save the agent's ordered list for the active repository.
  Verify: component — click; the PUT goes to the route with `?repoId=<active repo>` and its body holds the new
  ordered paths.
- AC-7 IF saving fails, THEN the Context tab SHALL restore the previous state and show the error inline.
  Verify: component — PUT 500; checkbox reverts, error text visible.
- AC-8 The Context tab SHALL let the user move an attached row up or down by drag and by "Move up" / "Move down"
  buttons.
  Verify: component — "Move down" on row 1; PUT body order swapped.
- AC-9 WHEN the agent links enabled skills with documents for the active repository, the Context tab SHALL show those
  documents as read-only rows naming the skill.
  Verify: component — skill with one document; row checkbox disabled, skill name shown.
- AC-10 The Context tab SHALL show the estimated total tokens of the agent's effective documents, inherited ones included.
  Verify: unit (helpers sum, duplicates counted once) + component — footer total.
- AC-10a IF that total exceeds the run's 8,000-token project-context budget (server AC-20), THEN the Context tab
  SHALL show a warning in text, next to the total, that a run leaves out the documents that do not fit.
  Verify: unit (helpers: 8,000 not over, 8,001 over) + component — total 8,100; warning visible; total 400; none.
- AC-11 The Context tab SHALL state that attached documents are injected as an untrusted `## Project context` block
  into every run.
  Verify: component — footer text visible.
- AC-12 IF an attached path is not in the current listing, THEN the Context tab SHALL show it as a missing row with
  a Detach action.
  Verify: component — attached path absent from the list; "missing" text and Detach button.

Shared states (agent and skill editors)

- AC-13 WHEN the user clicks Preview, the Context tab SHALL show the document rendered by the `Markdown` primitive
  with raw HTML not rendered.
  Verify: component — content with `<img onerror>`; no `img` element, heading rendered.
- AC-14 WHEN a path is longer than its row, the Context tab SHALL truncate it and show the full path in a tooltip.
  Verify: component — long path; `title` (or tooltip) holds the full path.
- AC-15 WHILE the repository list or the document list is loading, the Context tab SHALL show a loading state.
  Verify: component — pending `GET /repos` then pending context; loading state, no "no repository" flash.
- AC-16 IF loading the document list fails, THEN the Context tab SHALL show the error with a Retry button.
  Verify: component — 500 then click Retry; the list is requested again.
- AC-17 IF no repository is imported, THEN the Context tab SHALL show an empty state that links to importing a repository.
  Verify: component — empty repo list; link present.
- AC-18 IF the listing returns reason `no_clone`, THEN the Context tab SHALL show that the repository is not cloned.
  Verify: component — `reason: "no_clone"`; message visible.
- AC-19 IF the repository has no documents, THEN the Context tab SHALL show an empty state naming the searched roots.
  Verify: component — empty list; roots text visible.
- AC-20 IF the listing is truncated, THEN the Context tab SHALL say that only the first 1,000 documents are shown.
  Verify: component — `truncated: true`; notice visible.
- AC-21 WHEN the active repository changes, the Context tab SHALL show the documents and attachments of the new repository.
  Verify: component — switch repo; requests carry the new repo id, rows replaced.
- AC-22 The Context tab SHALL give each checkbox, Preview and move button an accessible name that includes the path.
  Verify: component — `getByRole("checkbox", { name: /security-baseline\.md/ })`, same for the buttons.

Skill editor

- AC-23 The skill editor's Context tab SHALL replace the M2 placeholder with the same list, headed "Project context
  to use — N attached" and the note that any agent using the skill inherits these documents.
  Verify: component — `?tab=context`; header and note visible, no "arrives in M5".
- AC-24 The skill editor SHALL show a "Serializes as" box with the `## Project context` heading and the attached
  paths in order.
  Verify: component — one attached; box shows the heading and path.

Trace drawer

- AC-25 WHEN a run trace has project documents, the trace drawer's "Specs read" row SHALL show each path with its
  tokens and status, naming `missing`, `no_clone` and `over_budget` in text.
  Verify: component — one entry per status; each status text visible.
- AC-26 WHEN a run trace records a clone commit, the trace drawer SHALL show its short hash in the "Specs read" row.
  Verify: component — commit `abc1234def`; `abc1234` visible.
- AC-27 IF a trace stores `specs_read` as plain strings, THEN the trace drawer SHALL show the paths without tokens.
  Verify: component — legacy trace; paths render, no error.
- AC-28 The trace drawer SHALL label the project-context prompt block "Project context (untrusted)".
  Verify: component — trace with `prompt_assembly.specs`; label visible.

## Edge cases

- No repository, repositories still loading, no clone, no documents, load error, truncated list → AC-15–AC-20.
- Attached file deleted → AC-12. Long paths → AC-14. Active repository switched → AC-21.
- Double toggle while saving → the last click wins, one request in flight per agent (AC-6, AC-7).
- On `/agents` and `/skills` the active repository is implicit (last selected or first) → AC-3 names it.

## Non-functional

- Accessibility: keyboard reaches every checkbox, Preview and move button; accessible names (AC-22); reorder
  without a mouse (AC-8); status in text, not colour only (AC-25).
- Performance: the filter runs in the browser over at most 1,000 rows (AC-20).

## Inputs (provenance)

- Document list and token estimates `[deterministic: server reader]`; attachments `[deterministic: DB]`;
  run documents and commit `[reused: run trace]`; 0 LLM calls.

## Untrusted inputs

Document paths, titles and content are repository text. They render as React text or through the `Markdown`
primitive without raw HTML (`client/src/vendor/ui/primitives/Markdown.tsx`); nothing goes into `dangerouslySetInnerHTML`.

## Module interactions

- Pages: `/agents/[id]?tab=context`, the skill detail `?tab=context` under `/skills`, the trace drawer under
  `/repos/[repoId]/pulls/[number]`.
- Routes via hooks: `GET /repos/:repoId/context`, `GET /repos/:repoId/context/file?path=`,
  `GET|PUT /agents/:id/context?repoId=`, `GET|PUT /skills/:id/context?repoId=`.
- Active repository: `useActiveRepo()` (`client/src/lib/repo-context.tsx:62`) — URL, then stored choice, then the
  first repository, else none; wait until the repositories are loaded before showing the "no repository" state.
- Contracts: the new document-list and attachment schemas and `RunTrace.specs_read` (objects, old strings accepted)
  plus the clone commit, in both shared copies. The placeholder `SpecFile` / `IndexStatus`
  (`client/src/vendor/shared/contracts/platform.ts:279`) and `useContextFiles` / `useReindexContext`
  (`client/src/lib/hooks/core.ts:127`) are replaced; `messages/en/context.json` is rewritten (its text claims every
  agent reads `.devdigest/specs/`). A component using the `context` namespace needs it in the test `MESSAGES`
  (`client/src/test/render.tsx:14`; client INSIGHTS 2026-11-29).
- The leftover `"context"` key in `activeKeyFor` (`client/src/components/app-shell/helpers.ts:21`) stays unused: no page.
- e2e: new tab labels may affect flows that assert tab text (`client/AGENTS.md`).

## Design review

| # | Element | Gap or proposal | Decision |
|---|---|---|---|
| D1 | `3.png` Project Context page | Edit, upload, add file/folder, coverage, chunks are outside the requirements; Edit would write into a runtime clone | rejected for M5 (answer 13) — non-goal |
| D2 | `3.png` root `.devdigest/specs/` | not a special root | accepted as ordinary `specs` match (answer 5) — server AC-2, AC-5 |
| D3 | `4.png`, `5.png` drag handles | drag only is not keyboard-accessible | accepted with buttons (answer 7) — AC-8 |
| D4 | `5.png` "## Project specifications" | conflicts with `## Project context` | `## Project context` everywhere (answer 14) — AC-24 |
| D5 | `4.png` agent tab | no inherited skill documents shown | accepted, read-only and counted (answer 18) — AC-9, AC-10 |
| D6 | `4.png`, `5.png` | no empty, loading, error, no-clone, missing, truncated states | accepted (answers 13, 23) — AC-12, AC-15–AC-20 |
| D7 | `4.png` rows | no per-row tokens; long paths | accepted (answer 20) — AC-2, AC-14 |
| D8 | `3.png` "Used by 3 agents" | needs a reverse lookup | deferred (answer 21) |
| D9 | `6.png` block label | "attached specs (untrusted)" vs current "Project context (dynamic)" | "Project context (untrusted)" (answer 14) — AC-28 |
| D10 | `4.png` save model | no Save button shown | save on click, roll back on failure (answer 16) — AC-6, AC-7 |
| D11 | `4.png` "between Skills and Evals" | Evals/Stats/CI tabs are not rendered today | Context is the third tab — AC-1 |
| D12 | `4.png`, `5.png` | no indication which repository the list belongs to | proposed from research 2 — AC-3 |

## Traceability

| AC | User story | Source | Verify |
|---|---|---|---|
| AC-1 | US-1 | requirement 3; `4.png`; D11 | component |
| AC-2 | US-1 | requirement 3; `4.png` rows; answer 20 | component |
| AC-3 | US-1 | D12; research 2 | component |
| AC-4 | US-1 | `4.png` "2 of 7 attached" | component |
| AC-5 | US-1 | requirement 3 search; `4.png` filter | unit + component |
| AC-6 | US-1 | answers 1, 16 | component |
| AC-7 | US-1 | answer 16 | component |
| AC-8 | US-1 | D3; answer 7 | component |
| AC-9 | US-2 | D5; answer 18 | component |
| AC-10 | US-3 | `4.png` footer; answer 18 | unit + component |
| AC-10a | US-3 | review note 2026-12-12: total over 8,000 had no warning; server AC-20 | unit + component |
| AC-11 | US-3 | `4.png` footer; requirement 4 | component |
| AC-12 | US-1 | edge: deleted file; requirement 4 | component |
| AC-13 | US-3 | requirement 3 preview; answer 15 | component |
| AC-14 | US-3 | answer 20 | component |
| AC-15 | US-1 | edge: loading; research 2 | component |
| AC-16 | US-1 | edge: error | component |
| AC-17 | US-1 | edge: no repository | component |
| AC-18 | US-1 | edge: no clone | component |
| AC-19 | US-1 | edge: empty | component |
| AC-20 | US-1 | answer 23 | component |
| AC-21 | US-1 | answer 1; edge: repo switch | component |
| AC-22 | US-1 | accessibility | component |
| AC-23 | US-2 | requirement 3; `5.png` | component |
| AC-24 | US-2 | `5.png` SERIALIZES AS; answer 14 | component |
| AC-25 | US-4 | requirement 5; `6.png`; answer 10 | component |
| AC-26 | US-4 | answer 17 | component |
| AC-27 | US-4 | answer 10; edge: old traces | component |
| AC-28 | US-4 | D9; answer 14 | component |

## [NEEDS CLARIFICATION]

- none

## Changelog

- 2026-12-06 — created (draft).
- 2026-12-06 — applied the user's answers to Q1–Q23 and research: Context is the third agent tab, repository named
  and gated on load, save on click, drag plus buttons, inherited rows, per-row tokens, Markdown preview, commit and
  status in the trace drawer, stubs replaced; split compound ACs; all markers closed (still draft).
- 2026-12-06 — approved by the user (spec text and the four decisions the spec-creator added: symlinks never listed, list tokens are an estimate, the tab names its repository, the "Project context (untrusted)" block label).
- 2026-12-06 — AC-6 verification hint corrected: the repo id travels in the `?repoId=` query, as the server spec's
  route says, not in the PUT body (found by the implementation-planner; fix approved by the user, status stays approved).
- 2026-12-06 — added the `Superseded by: SPEC-02` pointer (Project Context page lifts the page and used-by
  non-goals); no AC of this spec changed.
- 2026-12-12 — added AC-10a: a warning when the effective token total exceeds the 8,000-token run budget (server
  AC-20). Grouping "Serializes as" by type was declined: the prompt block is flat (`reviewer-core/src/prompt.ts:188`).
  Approved by the user; status stays approved.
