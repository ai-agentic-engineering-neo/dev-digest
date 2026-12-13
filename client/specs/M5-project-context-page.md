# Spec: Project Context Page (client) | Spec ID: SPEC-02 | Status: approved

Supersedes: [SPEC-01 client](M5-project-context-folder.md) — its non-goals "the standalone Project Context page …
and a sidebar item for it" and "'Used by N agents' (deferred)" (design decisions D1, read-only part only, and D8)
Milestone: M5 · Related specs: [server](../../server/specs/M5-project-context-page.md); reuses the hooks and preview
of [SPEC-01 client](M5-project-context-folder.md)
Design: session image `9.png` — sidebar item "Project Context" under Workspace; left column (title, root
`.devdigest/specs/`, toolbar new file / new folder / upload / refresh, document list, "Indexed" footer); right pane
(file name, Preview | Edit switch, "Used by 3 agents", coverage ring, rendered Markdown)

Written by the `spec-creator` agent (rules: [`.claude/agents/spec-creator.md`](../../.claude/agents/spec-creator.md)).
Status moves draft → approved (by the user, with no open clarification left) → implemented.
A spec describes behaviour and limits, not implementation. One to three pages.

## Problem and why

A repository's documents are visible only inside the agent and skill Context tabs
(`client/src/components/context-docs/ContextDocsPanel.tsx`). There is no page to browse them, no sidebar entry
(`client/src/vendor/ui/nav.ts:21` has only Pull Requests under WORKSPACE, although `shell.json` already has the
`nav.context` label and `activeKeyFor` maps `/context`, `client/src/components/app-shell/helpers.ts:21`), and no
answer to "which agents read this".

## Goals / Non-goals

- Goal: a read-only Project Context page per repository: document tree with filter, rendered preview, refresh, and
  "Used by N agents" with the list of those agents.
- Non-goal (declined by the user, 2026-12-06): the Edit mode, new file, new folder and upload from `9.png`; any
  write to documents.
- Non-goal (declined by the user): the coverage score and the "Indexed: N files · N chunks" footer.
- Non-goal: attaching documents from this page (that stays in the agent and skill Context tabs).
- Non-goal: a sidebar keyboard shortcut (`g`-key) for the page (answer Q11).

## User stories

- US-1 As a user, I want to open Project Context from the sidebar and read the repository's documents rendered, so
  that I know which rules the reviewers can be given.
- US-2 As an agent author, I want to see which agents use the open document, so that I know whose reviews it affects.

## Acceptance criteria (EARS)

Navigation and list

- AC-1 The sidebar SHALL show "Project Context" in WORKSPACE after Pull Requests, linking to the active repository's
  Project Context page (`/repos/:repoId/context`).
  Verify: component — shell with active repo `r1`; link to `/repos/r1/context` after "Pull Requests".
- AC-2 WHILE the Project Context page is open, the sidebar SHALL mark "Project Context" as the active item.
  Verify: component — pathname `/repos/r1/context`; item has `aria-current`.
- AC-3 The Project Context page SHALL show in its left-column header the repository's full name and the configured
  globs from the listing.
  Verify: component — `globs: ["**/{specs,docs,insights}/**/*.md", "**/INSIGHTS.md"]`; repo name and both globs visible.
- AC-4 WHEN the listing loads, the Project Context page SHALL show the documents as a tree of collapsible folders
  by directory, folders before files, each level sorted by name.
  Verify: unit (helpers: paths → tree) + component — `specs/x/b.md`, `docs/a.md`, `README-notes.md`; folders `docs`,
  `specs` > `x`; files under them.
- AC-5 WHEN the user types in the filter, the Project Context page SHALL show only documents whose path or title
  contains the text, ignoring case, together with their folders.
  Verify: unit (helpers) + component — "rate" leaves `rate-limiting.prd.md` and its parent folder.
- AC-6 IF the filter matches no document, THEN the Project Context page SHALL show a "no matches" message.
  Verify: component — "zzz"; message visible.
- AC-7 WHEN a name is longer than its row, the Project Context page SHALL truncate it and show the full path in a tooltip.
  Verify: component — long path; `title` holds the full path.
- AC-8 WHILE the repository list or the document list is loading, the Project Context page SHALL show a loading
  state and not the "no repository" state.
  Verify: component — pending `GET /repos`; loading visible, no empty state.
- AC-9 IF loading the document list fails, THEN the Project Context page SHALL show the error with a Retry button.
  Verify: component — 500, click Retry; listing requested again.
- AC-10 IF the listing has reason `no_clone`, THEN the Project Context page SHALL say the repository is not cloned.
  Verify: component — `reason: "no_clone"`; message visible.
- AC-11 IF the repository has no documents, THEN the Project Context page SHALL show an empty state naming the
  searched globs.
  Verify: component — empty list; globs visible.
- AC-12 IF the listing is truncated, THEN the Project Context page SHALL say only the first 1,000 documents are shown.
  Verify: component — `truncated: true`; notice visible.
- AC-13 WHEN the user clicks Refresh, the Project Context page SHALL request the listing and the open document again,
  without starting a resync.
  Verify: component — click; one new listing request and one new file request; no `POST …/resync`.

Preview

- AC-14 WHEN the user selects a document, the Project Context page SHALL show its file name, its full path and its
  content rendered by the `Markdown` primitive, without raw HTML or loaded images.
  Verify: component — content with `<img onerror>` and `# T`; heading rendered, no `img` element.
- AC-15 WHEN the user selects a document, the Project Context page SHALL put its path in the URL (`?path=`).
  Verify: component — click a row; router receives `?path=docs/a.md`.
- AC-16 WHEN the page opens with `?path=` naming a listed document, the Project Context page SHALL open that
  document and expand its folders.
  Verify: component — render with `?path=specs/x/b.md`; content shown, `specs` and `x` expanded.
- AC-17 WHEN the page opens without `?path=` and the list is not empty, the Project Context page SHALL open the
  first document of the tree.
  Verify: component — no `?path`; first file selected and shown.
- AC-18 IF `?path=` names no listed document, THEN the Project Context page SHALL show "Document not found" in the
  right pane and keep the tree usable.
  Verify: component — `?path=gone.md`; message visible, rows clickable.
- AC-19 WHILE the open document is loading, the Project Context page SHALL show a loading state in the right pane.
  Verify: component — pending file request; loading visible.

Used by

- AC-20 The Project Context page SHALL show "Used by N agents" for the open document, with singular and zero forms
  ("Used by 1 agent", "Not used by any agent").
  Verify: component — counts 0, 1, 3; three texts.
- AC-21 WHEN the user activates the used-by control, the Project Context page SHALL list the agents by name, each
  linking to `/agents/:id?tab=context`.
  Verify: component — click; link `/agents/a1?tab=context` with the agent's name.
- AC-22 WHILE the open document has no using agents, the Project Context page SHALL show the zero text without an
  agent list control.
  Verify: component — count 0; no button for the list.

Accessibility

- AC-23 The Project Context page SHALL give the icon-only Refresh button and the filter accessible names, and expose
  folders with their expanded or collapsed state.
  Verify: component — `getByRole("button", { name: "Refresh" })`; folder button has `aria-expanded`.

## Edge cases

- No repository, loading, no clone, empty, error, truncated → AC-8–AC-12. Unknown `?path` → AC-18.
- Filter with no match → AC-6. Long names → AC-7. Document gone after Refresh while open → AC-18.
- The file request for a listed document fails: a 404 shows the same "Document not found" as AC-18; any other error
  shows the existing preview error text of the context panel.
- The used-by agent list is shown in the server's order (name, ignoring case, then id; server spec); the client does
  not re-sort it.
- Repository switched in the sidebar picker: the page follows the route's `repoId`; `?path` of the old repository
  falls to AC-18.
- Same file name in two folders: the tree keeps them apart, the header shows the full path (AC-4, AC-14).
- e2e: the new sidebar item and page text may affect flows that assert sidebar text (`client/AGENTS.md`).

## Non-functional

- Accessibility: AC-23; keyboard reaches folders, documents, filter, Refresh and the used-by control; the selected
  document is announced (`aria-current` or `aria-selected`).
- Performance: tree building and filtering run in the browser over at most 1,000 documents; reopening a document
  inside the query cache lifetime shows it without a new request.

## Inputs (provenance)

- Document list, content and used-by `[deterministic: server routes]`; 0 LLM calls.

## Untrusted inputs

Paths, titles and contents are repository text: React text or the `Markdown` primitive, which renders images as
inert text (`client/src/vendor/ui/primitives/Markdown.tsx:21`); nothing goes into `dangerouslySetInnerHTML`. A path
in `?path=` is only matched against the listing and sent to the existing file route, which answers 404 to anything
unlisted (SPEC-01 server AC-11).

## Module interactions

- Page: `/repos/[repoId]/context` (route style of `/repos/[repoId]/conventions`). Sidebar entry: a WORKSPACE item in
  `@devdigest/ui` `NAV` (`client/src/vendor/ui/nav.ts:21`), a deliberate vendor change as Conventions made; the label
  key `nav.context` exists in `messages/en/shell.json:22`.
- Second deliberate vendor change (accepted by the user, 2026-12-06): the active sidebar item gets
  `aria-current="page"` in `client/src/vendor/ui/shell/NavItem.tsx`, which today marks it by style only
  (`NavItem.tsx:32`). AC-2 depends on it.
- Hooks: `useRepoContextDocs`, `useContextFile` (`client/src/lib/hooks/context.ts:16`, `:24`); no new route.
- Contract: `ContextDocument` gains the used-by agents and count (server spec), in both shared copies.
- New `context` messages must be in the test `MESSAGES` (`client/src/test/render.tsx:14`; client INSIGHTS 2026-11-29).

## Design review

| # | Element (`9.png`) | Gap or proposal | Decision |
|---|---|---|---|
| D1 | header `.devdigest/specs/` | listing spans several globs; one root label is wrong | accepted: repo name and globs (Q7) — AC-3 |
| D2 | flat list of 6 names | up to 1,000 documents across folders; duplicate names ambiguous | accepted: tree by directory (Q7) — AC-4 |
| D3 | no search | needed at 1,000 rows | accepted: filter (Q7) — AC-5, AC-6 |
| D4 | new file, new folder, upload icons | | declined by the user (Q2) — non-goal |
| D5 | Preview \| Edit switch | with no Edit mode a one-option switch is noise | design deviation: no switch; the header shows file name, full path and used-by — AC-14, AC-20 |
| D6 | refresh icon | refetch vs resync | accepted: refetch only (Q6) — AC-13 |
| D7 | "Used by 3 agents" | zero and singular forms; who they are | accepted: list of agents (Q3) — AC-20–AC-22 |
| D8 | no loading, empty, error, no-clone, truncated states | | proposed with the spec — AC-8–AC-12, AC-19 |
| D9 | icon-only toolbar | no accessible names | proposed with the spec — AC-23 |
| D10 | selected document | lost on reload | accepted: `?path=`, first document by default (Q11) — AC-15–AC-17 |
| D11 | coverage ring, "Indexed" footer | | declined by the user — non-goal |

## Traceability

| AC | User story | Source | Verify |
|---|---|---|---|
| AC-1 | US-1 | `9.png` sidebar; request | component |
| AC-2 | US-1 | `9.png` sidebar active item | component |
| AC-3 | US-1 | D1; answer Q7 | component |
| AC-4 | US-1 | D2; answer Q7 | unit + component |
| AC-5 | US-1 | D3; answer Q7 | unit + component |
| AC-6 | US-1 | edge: filter no match | component |
| AC-7 | US-1 | edge: long names | component |
| AC-8 | US-1 | D8; SPEC-01 AC-15 | component |
| AC-9 | US-1 | D8 | component |
| AC-10 | US-1 | D8; SPEC-01 server AC-7 | component |
| AC-11 | US-1 | D8 | component |
| AC-12 | US-1 | D8; SPEC-01 server AC-9 | component |
| AC-13 | US-1 | D6; answer Q6 | component |
| AC-14 | US-1 | `9.png` preview; D5; SPEC-01 AC-13 | component |
| AC-15 | US-1 | D10; answer Q11 | component |
| AC-16 | US-1 | D10; answer Q11 | component |
| AC-17 | US-1 | `9.png` first row selected; answer Q11 | component |
| AC-18 | US-1 | edge: unknown path | component |
| AC-19 | US-1 | D8 | component |
| AC-20 | US-2 | `9.png` used by; D7 | component |
| AC-21 | US-2 | D7; answer Q3 | component |
| AC-22 | US-2 | D7 | component |
| AC-23 | US-1, US-2 | D9 | component |

## [NEEDS CLARIFICATION]

- none

## Changelog

- 2026-12-06 — created (draft) from the change request lifting SPEC-01's page, editing and used-by non-goals.
- 2026-12-06 — applied the user's answers: page is read-only (Edit, new file, new folder, upload declined); used-by
  with agent list (Q3); Refresh refetches only (Q6); tree with filter and repo/globs header (Q7); `?path=` and first
  document by default, no shortcut (Q11); Preview | Edit switch dropped as a design deviation. All markers closed
  (still draft).
- 2026-12-06 — amendments from the implementation-planner's review, decided by the user (status stays approved):
  `aria-current="page"` added to the vendored `NavItem` as a second deliberate vendor change (AC-2); file-load
  failures recorded (404 → "Document not found", other → existing preview error); used-by list in server order.
- 2026-12-06 — approved by the user (disabled agents count in "Used by", as drafted).
- 2026-12-06 — visual alignment with the N6 design, asked by the user ("лише вигляд"): full-height side panel, repository name in the breadcrumb, tree rows and document header bar as designed, document typography. No acceptance criterion changes; Edit, new file, new folder, upload, coverage and the index footer stay non-goals.
