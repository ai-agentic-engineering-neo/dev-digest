# client — insights

What the code of this module does not show: lasting facts about it, and the
lessons of past work sessions. Read it before working here. It is the one place
for this knowledge: the `engineering-insights` skill appends to it, and people
edit it.

- **Key Facts** is curated. Edit or remove an entry when it stops being true.
  Format: `### YYYY-MM-DD — short title`, then **What happened**, **Why** and
  **Rule**.
- Every other section is append-only. Add entries, never rewrite or delete
  them; correct one by appending a new dated entry that names it. Format:
  `- YYYY-MM-DD — <specific lesson and the action to take>. Evidence: path:line`

## Key Facts

<!-- Lasting facts about the module, promoted from the sections below. -->

### 2026-11-21 — The client's contract copy differs from the server's

**What happened:** `src/vendor/shared` differs from
`../server/src/vendor/shared` in five files (see `../server/INSIGHTS.md`).

**Why:** the contracts are vendored per package with no sync check, and client
tests mock `fetch`, so a mismatch does not fail any client test.

**Rule:** before building on a contract here, diff it against the server copy;
treat the server copy as the one the API actually validates against.

### 2026-11-22 — A findings counter must equal what a click on it shows

**What happened:** the severity filter on a review run (`SeverityFilter` inside
`FindingsPanel`) shows a counter per level next to `Hide low confidence`. The
counters are computed after the confidence filter and before the severity
filter, and both filters live in the panel's local state, so nothing is
requested when a counter is clicked.

**Why:** the list a reviewer sees is the result of both filters. A counter taken
from the unfiltered run stops matching the list as soon as the toggle is on, and
an empty level that is also the active filter would leave no way to clear it.

**Rule:** derive every count and every list in `FindingsPanel` from the findings
already loaded, through the helpers in `FindingsPanel/helpers.ts`; count before
the filter the counter itself applies and after every other filter; never
disable the control that clears the active filter.

## What Works

<!-- Approaches and solutions that worked here. -->

## What Doesn't Work

<!-- Dead ends and antipatterns. The most valuable section; do not skip it. -->

- 2026-11-21 — Never run a second `next dev` in `client/` (any port) while `pnpm dev` is up: both share `client/.next`, and the original server then 404s its chunks (`ChunkLoadError: Loading chunk app/agents/page failed`). Recovery: stop it, `rm -rf .next`, `pnpm dev`. Evidence: scripts/e2e.sh:148

- 2026-11-22 — Do not set `borderColor` next to `borderLeftColor` in an inline style: `borderColor` is itself a shorthand, so React warns ("Updating a style property during rerender (borderColor) when a conflicting property is set") and can drop the left colour whenever the value changes, e.g. when the focused finding card moves. Use the four per-side longhands for both colour and width. Evidence: client/src/app/repos/[repoId]/pulls/[number]/_components/FindingCard/styles.ts:11

- 2026-11-29 — A position requirement ("the dot sits next to the file path") is not proven by the jsdom suite: an agent added the flex styles but left the dot element after the `+N −M` stat, every test passed, and only a measurement in the browser (path ends at x=689, dot at x=1323) showed it. jsdom has no layout, so for "next to / before / after" check the rendered page, and where order matters assert DOM order in the component test. Evidence: client/src/components/diff-viewer/FileCard/FileCard.tsx:83

- 2026-11-29 — Do not use seeded PR #482 on a long-lived dev database to check findings on Files changed: once the agents have been re-run on it and found nothing, each agent's latest review is empty, so the tab (like the list's FINDINGS column) shows no dots and no cards. Use a PR that has findings in its latest reviews, or a fresh database (the hermetic e2e one), where only the seeded reviews exist. Evidence: client/src/app/repos/[repoId]/pulls/helpers.ts:15
- 2026-12-05 — Running `pnpm build` while `./scripts/dev.sh` is up overwrites `client/.next` under `next dev`; every page then fails with `Cannot find module './NNN.js'` in `_document.js`. Don't build during a dev session (rely on `pnpm typecheck`/tests), or stop dev.sh, delete `client/.next` and start it again (stopping the web stops the API too, dev.sh traps EXIT). Evidence: scripts/dev.sh:110

- 2026-12-06 — In a Project Context page test, clicking the folder of the default first document to "open" it: the default document auto-expands its ancestors, so the click closes the folder. Click a row inside the already-open folder instead. Evidence: client/src/app/repos/[repoId]/context/_components/ProjectContextView/ProjectContextView.test.tsx:105
- 2026-12-13 — `fireEvent.click(await findByRole('button'))` on a button that stays disabled until a list query loads is a silent no-op: `findByRole` resolves at once on the disabled button. Await a list row first (`await findByText(<row>)`), then click. Evidence: client/src/app/agents/[id]/_components/AgentEditor/_components/EvalsTab/EvalsTab.test.tsx:104
- 2026-12-13 — Polling several runs with `useQueries` and waiting for every `data.status !== 'running'` leaves the UI busy forever when one poll errors (its `data` stays undefined). Count `isError` as ended and show an inline error. Evidence: client/src/app/evals/_components/EvalDashboard/helpers.ts
- 2026-12-20 — `findByText("acme/api")` fails with "multiple elements" once a page shows the repo both in an installation row and in the shared `CiRunsTable`. Anchor the query on text that only one component renders, such as "Workflow v2". Evidence: client/src/app/agents/[id]/_components/AgentEditor/_components/CiTab/CiTab.test.tsx
- 2026-12-20 — `getByRole("status")` in a `renderWithProviders` test finds two elements, because the toast region is also `role="status"`; query the loading text by text instead. Evidence: client/src/app/repos/[repoId]/multi-agent/[multiRunId]/_components/MultiRunResults/MultiRunResults.test.tsx

## Codebase Patterns

<!-- Conventions and structure that are not obvious from one file. -->

- 2026-11-21 — Failed runs carry `tokens_in/out = 0` (not null) in `RunSummary`; gate any token/cost display on `status === "done"` or a failed run renders `0→0`. Evidence: client/src/app/repos/[repoId]/pulls/[number]/_components/RunHistory/RunHistory.tsx:204

- 2026-11-22 — `Chip` (active style fixed to the accent colour, count after the label) and `SeverityBadge` (a `span`, not a button) cannot be a severity-coloured toggle, and `src/vendor/ui` is off limits for feature work. Build such a control locally under `_components/` as a `<button aria-pressed>` and take colours from the `SEV` tokens of `@devdigest/ui`; put the label text in `messages/en`, not `SEV[x].label`. Evidence: client/src/app/repos/[repoId]/pulls/[number]/_components/SeverityFilter/SeverityFilter.tsx:39

- 2026-11-23 — An overlay opened from a PR list row must be `position: fixed`: the table card has `overflow: hidden`, so an absolutely positioned child is clipped at the card's edge. Keep it a DOM child of the element that opens it, with padding instead of a gap between the two, so the pointer can move onto it without a `mouseleave`; stop the click inside it, because the whole row is clickable; and close it on scroll, since a fixed overlay does not follow its row. `@devdigest/ui` has no popover, and `Dropdown` opens on click with a fixed item list. Evidence: client/src/app/repos/[repoId]/pulls/_components/FindingsCell/styles.ts:31

- 2026-11-23 — To load data only when a control is opened, pass `null` as the id to the existing query hook (`usePrReviews(open ? pr.id : null)`): every hook here is `enabled: !!id`, so no `enabled` parameter is needed, and the result is cached for the next open. Evidence: client/src/app/repos/[repoId]/pulls/_components/FindingsCell/FindingsCell.tsx:43

- 2026-11-26 — Code added to a `.tsx` copies that file's habits: in a folder that already has `constants.ts` / `helpers.ts`, an agent put new thresholds and rules there unprompted, while in a `.tsx` with an inline constant it added two more inline, wrote the rule into JSX and hardcoded English labels "like the rest of this header's strings". 19 such declarations exist (grep 1 of the skill lists them). When you edit one of those files, create the sibling `constants.ts` / `helpers.ts` / `styles.ts` and the message key for what you add, move only the declarations you change, and name what you left. Evidence: .claude/skills/frontend-architecture/SKILL.md:79

- 2026-11-28 — Component tests that need data go through `renderWithProviders` + `mockApi` (`src/test/render.tsx`), never `vi.mock` of `@/lib/hooks/*`. `renderWithProviders` passes the providers as RTL's `wrapper`, so `view.rerender(<X … />)` keeps them and the query cache; `mockApi` answers an error status when `respond` returns `new ApiErrorReply(status, body)`; `vitest.config.ts` sets `unstubGlobals: true`, so no test file calls `vi.unstubAllGlobals()`. Evidence: client/src/test/render.tsx:18
- 2026-11-28 — A helper needed by two component folders of one route (the evidence `path:start-end` label used by ConventionCard and CreateConventionSkillModal) goes to the route's own `helpers.ts`; importing it from the other folder's `helpers.ts` is the fe-arch import-direction critical. Evidence: client/src/app/repos/[repoId]/conventions/helpers.ts:22
- 2026-11-29 — `renderWithProviders` only provides the namespaces listed in `MESSAGES` (src/test/render.tsx); a new `messages/en/<ns>.json` or a component newly using another namespace fails with missing-message errors until the import is added there. Evidence: client/src/test/render.tsx:14
- 2026-11-29 — The shared `diff-viewer` knows no `prReview` namespace and no severity rank: a route that wants to show findings passes `findings: DiffFindingsApi` (cards through `renderCard`, every string already translated, findings most severe first). With no `findings` prop the viewer renders as before, which keeps `VersionDiffModal` and `smoke.test.tsx` (only `shell` messages) green. Evidence: client/src/components/diff-viewer/findings.ts:1

- 2026-12-06 — A `_components` child folder may not import its parent folder's `constants.ts` or `helpers.ts`: depcruise rule `component-folder-entered-through-index` fails `pnpm deps:validate`. Pass the derived values in as props (the panel computes `name`/`dir` for `ContextDocRow`), or keep a child-only constant in the child's own `constants.ts`. Evidence: client/src/components/context-docs/_components/ContextDocRow/constants.ts:4
- 2026-12-13 — A sidebar item's `key` must equal what `activeKeyFor(pathname)` returns, or `aria-current` never lights up: `/evals…` maps to `"eval"`, not `"evals"`. Check `app-shell/helpers.ts` before naming a nav key; the icon registry has `Edit`, not `Pencil`. Evidence: client/src/components/app-shell/helpers.ts:26
- 2026-12-20 — A button that fires a mutation needs a ref guard against a fast double press; `isPending` is stale until React re-renders and lets two POSTs through. Evidence: client/src/app/repos/[repoId]/multi-agent/_components/ConfigureRun/ConfigureRun.tsx:44

## Tool & Library Notes

<!-- Quirks of dependencies and tooling. -->

- 2026-11-28 — next-intl messages are ICU: a literal `<name>` in a string is parsed as an unclosed rich-text tag and the message fails at render (`INVALID_MESSAGE: UNCLOSED_TAG`, logged, not thrown), so tests still pass while the UI shows the key. Avoid `<…>` in `messages/en/*.json` text, or escape it. Evidence: client/messages/en/skills.json

- 2026-11-28 — React Query keys live only in `src/lib/hooks/query-keys.ts`, and a mutation that renders its own error must set `meta: { errorUi: "inline" }` (typed via the `Register` augmentation in `src/lib/error-policy.ts`), or the global MutationCache toasts it a second time. Prefer `mutate(vars, { onSuccess })` over `mutateAsync` in a component: an un-caught `mutateAsync` rejection is an unhandled promise on top of the toast. Evidence: client/src/lib/error-policy.ts:36

- 2026-11-22 — A vitest path filter that contains the route folders `[repoId]` / `[number]` matches nothing ("No test files found"), with or without escaping the brackets. Filter by a plain name fragment instead: `pnpm exec vitest run FindingsPanel SeverityFilter`. Evidence: client/vitest.config.ts:18
- 2026-11-29 — `pnpm typecheck` can fail with `.next/types/validator.ts ... 'LayoutProps'` / `routes.d.ts is not a module` while the dev server on :3000 regenerates `client/.next`; it is not a code error. Wait a few seconds and rerun before touching anything. Evidence: client/tsconfig.json:1

- 2026-11-29 — `@testing-library/user-event` is not a dependency of `client/`; component tests click with `fireEvent` from `@testing-library/react` (do not add the package for one test). Evidence: client/src/app/settings/[section]/_components/SettingsView/_components/SettingsApiKeys/SettingsApiKeys.test.tsx:1
- 2026-12-05 — `renderWithProviders` mounts `ToastProvider`, which renders its own `role="status"` region, so `getByRole("status")` in a card test matches two elements. Assert a banner by its text (or scope with `within`). Evidence: client/src/test/render.tsx:27

- 2026-12-06 — `mockApi` (`src/test/render.tsx`) records the URL pathname only, so a query string such as `?repoId=` cannot be asserted from its calls. To assert a query, read the full URLs from `vi.mocked(fetch).mock.calls`. Evidence: client/src/components/context-docs/ContextDocsPanel.test.tsx:66

- 2026-12-06 — The `@devdigest/ui` `Tabs` primitive renders plain buttons with no `role="tab"` or `aria-selected`, so `getByRole('tab')` finds nothing. In tests find tabs as buttons and read the selected one from `style.borderBottom` (accent colour). Evidence: client/src/app/agents/[id]/_components/AgentEditor/AgentEditor.test.tsx:104

- 2026-12-06 — The client tsconfig has `noUncheckedIndexedAccess`, so a test that does `const x = arr[0]; x.kind` passes in vitest but fails `pnpm typecheck` (TS18048). Write `arr[0]?.` in tests, and run typecheck, not only vitest, after writing a test file. Evidence: client/src/app/repos/[repoId]/context/helpers.test.ts:43

- 2026-12-06 — `Icon` from `@devdigest/ui` is an object of components (`<Icon.Folder />`), not a component with a `name` prop. `<Icon name=… />` passes typecheck and fails at render with "Element type is invalid". Evidence: client/src/vendor/ui/icons.tsx:116
- 2026-12-06 — jsdom has no `Element.prototype.scrollIntoView`. A component that scrolls on mount or on open must call it as `el?.scrollIntoView?.(...)`, or every test that renders it throws; a test that needs to assert the scroll stubs the prototype method. Evidence: client/src/components/diff-viewer/FileCard/FileCard.tsx:87
- 2026-12-06 — `@devdigest/ui` `Button` does not forward refs. To return focus to it after an async action, wrap it in an element that holds the ref and focus its `button` child. Evidence: client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/PrBriefCard/PrBriefCard.tsx:35
- 2026-12-06 — The `Markdown` primitive styles only paragraphs, links, inline code and `strong`; headings, lists and tables fall back to the reset and render as plain text. A page that shows a whole document wraps `Markdown` in an element with the `dd-doc` class (`DOC_PROSE_CLASS`), which `src/app/globals.css` styles; do not edit the vendored primitive for this. Evidence: client/src/app/repos/[repoId]/context/_components/DocPane/constants.ts:2
- 2026-12-13 — `renderWithProviders(...).rerender(ui)` keeps the providers; wrapping `ui` in `NextIntlClientProvider` again nests a second one. Pass the bare component. Evidence: client/src/test/render.tsx:24
- 2026-12-20 — In a next-intl messages file, a key that appears twice in one object (`"install": "Install"` and later `"install": {…}`) keeps only the last value. `t("install")` then logs INSUFFICIENT_PATH. Give the nested block its own key, such as `installStep`. Evidence: client/messages/en/ci.json:116
- 2026-12-20 — Moving a component folder from `src/app/**/_components` to `src/components` makes dependency-cruiser's `component-folder-entered-through-index` rule match its nested components (they import the parent's styles/helpers/constants). The rule now has `pathNot: '^src/components/'`; that leaves a sibling nested component's internals inside one shared folder unguarded, so do not import them, and run `pnpm deps:validate` after any such move. Evidence: client/.dependency-cruiser.cjs:76
- 2026-12-20 — `@testing-library/user-event` is not installed in `client/`: tests use `fireEvent`, so real Tab/Space key presses cannot be exercised. Evidence: client/package.json
- 2026-12-20 — Corrects the two 2026-12-20 entries above: `@testing-library/user-event` is now a devDependency of `client/`, so use `userEvent` for real Tab/Space/Escape presses; and the sibling-internals hole is closed by the rule `shared-nested-component-folder-entered-through-index` (it does not cover loose files directly in a `_components/` folder). Evidence: client/.dependency-cruiser.cjs, client/package.json

## Decisions

<!-- A decision and the reason for it. -->

- 2026-11-21 — Review-run headers get their cost from the already-loaded `usePrRuns` (map `run_id → cost_usd`, done runs only) rather than widening the `ReviewRecord` contract; reuse that map for any other per-review run metric. Evidence: client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsTab/FindingsTab.tsx:50

- 2026-11-22 — Severity counters are computed after `Hide low confidence` and before the severity filter, so a counter always equals the number of cards a click on it shows; counting the unfiltered run would break "the number matches the list" as soon as the toggle is on. A level with 0 findings is disabled, except when it is the active filter, because the toggle can empty the active level and the filter must still be clearable. Evidence: client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/FindingsPanel.tsx:36

- 2026-11-23 — The PR list's findings preview does not trust the list's numbers for its heading: it applies the server's rule itself (`latestFindingsPerAgent`: each agent's latest `kind = "review"` review) to the loaded reviews and heads the list with the number of findings it shows. The chips come from `PrMeta.findings_counts`, which refreshes every 60 s, so the two can differ for a moment after a new run; a heading taken from the chips would then disagree with the list under it. If the server rule changes, change this helper with it. Evidence: client/src/app/repos/[repoId]/pulls/helpers.ts:16

- 2026-11-26 — Where code goes in `client/src` is decided by its kind, not its size or reuse: every constant leaves the `.tsx` for `constants.ts` and every pure rule for `helpers.ts`, however small. Several published sources would keep small single-use code inline, and others reject the names `helpers.ts` and a per-component `index.ts`; the repo keeps all three because the convention already covered most folders and a rule without a judgement call can be checked with a grep. Do not relax it to "extract when reused" or rename the files without reading the trade-off first. Evidence: .claude/skills/frontend-architecture/references.md:28

- 2026-11-28 — An unsaved-edits guard for in-app navigation needs no router hook: `SkillDetail/useUnsavedGuard.ts` adds a capture-phase `click` listener on `document` while dirty, which runs before React's root listener, so `preventDefault()` + `stopPropagation()` stops a `next/link` before it navigates (sidebar, breadcrumb, cards). For a whole-card click, forward it to the card's own `<Link>` (`linkRef.current.click()`) instead of calling `router.push`, so it passes through the same guard. `router.push` calls and `g`-key shortcuts are not guarded. Evidence: client/src/app/skills/_components/SkillDetail/useUnsavedGuard.ts:22

- 2026-11-29 — A finding in the diff is anchored to `RIGHT:start_line` when that line is rendered, otherwise to the first rendered new-side line inside `start_line..end_line`, otherwise it goes to the file's end block. Grounding keeps a finding whose range only intersects a hunk (`reviewer-core/src/grounding.ts`, `rangeIntersects`), so `start_line` alone would push grounded findings out of the code. The search walks the rendered keys, never the range (a model can report a 1–10 000 range). The route's `finding_lines` are still plain `start_line`s; the client does not read them. Evidence: client/src/components/diff-viewer/helpers.ts:84
- 2026-12-12 — The client keeps its own `PROJECT_CONTEXT_MAX_TOKENS = 8000` for the Context tab's over-budget warning: the client cannot import server code, and the listing contract carries no budget. If the server budget (`server/src/modules/reviews/constants.ts:35`) changes, change the client copy too. Evidence: client/src/components/context-docs/constants.ts:12

## Recurring Errors & Fixes

<!-- An error seen more than once, with its fix. -->
- 2026-12-06 — A component test crashes with 'x is not iterable' after a card starts reading a second query: `mockApi` answers an unmocked GET with a non-array body. Guard any helper that iterates query data with `Array.isArray`, or mock that GET in the test. Evidence: client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/PrBriefCard/helpers.ts:50
- 2026-12-12 — next-intl formats a bare `{count}` placeholder without a thousands separator ("Total: 8100 estimated tokens"), while `{max, number}` prints "8,000". A test must match whichever form the message uses; read the message before writing the expected text. Evidence: client/messages/en/context.json:20
- 2026-12-13 — A component that gains a React Query hook breaks every existing test that renders it (or a parent) with a bare `NextIntlClientProvider`: no `QueryClient`, no new message namespace. Move those tests to `renderWithProviders` in the same step. Evidence: client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/FindingsPanel.test.tsx

## Session Notes

<!-- One dated line per work session. -->

- 2026-11-21 — Added CLAUDE.md, INSIGHTS.md, docs/ and specs/ for the package; no source code changed.

- 2026-11-21 — Built M1 run cost badge (client): `RunCostBadge` (compact/detailed) in PR list, timeline, review-run header and trace COST tile; spec client/specs/M1-cost-badge.md.

- 2026-11-22 — Built the M1 severity filter (client only): `SeverityFilter` counters above each run's findings, `countBySeverity` / `visibleFindings({ hideLow, severity })`; spec client/specs/M1-severity-filter.md. Checked live on seeded PR #482; the combination with `Hide low confidence` is covered by tests only, because no stored finding is below 0.65 confidence.

- 2026-11-23 — Built the M1 findings column (client): `FindingsCell` with severity chips and a hover preview headed `N findings in this run` on the PR list; spec client/specs/M1-findings-column.md. Checked live on seeded PR #482 (two agents, 5 findings), including the severity counters and `Hide low confidence` on the Performance Reviewer run, which now has a finding below 0.65 confidence. Merged `LEARNINGS.md` into this file.

- 2026-11-26 — Added the `frontend-architecture` skill (placement rules for `client/src`, with its source catalogue in `references.md`) and pointed `AGENTS.md` at it; removed the Axios, Vite, react-router and Tailwind-class advice from `react-best-practices`. No source code under `client/src` changed; the 19 inline declarations and 3 imports into another component folder's internals that the skill's greps list are still there.

- 2026-11-28 — Built M2 Skills (client): `/skills` list + detail (Config, Preview, Versions; Context/Evals/Stats empty states), create and two-step import modals, agent editor Skills tab (linked skills only, optimistic `POST /agents/:id/skills`), trace skills tokens/chips; e2e flow 08. `src/test/render.tsx` (`renderWithProviders`, `mockApi`) lets a component test run the real hooks against a stubbed `fetch` and assert the exact method/path/body. Built against the server spec while the server was in progress; not checked live.

- 2026-11-28 — M2 Skills review fixes (client): rules moved to helpers (SkillsTab, SkillDetail, PreviewTab, SkillsLayout, `parseAgentTab`), agent `TABS` moved to the route folder, import step held as one union in `useImportFlow`, `formatBytes`/read error translated, CreateSkillModal tests, e2e 08 made read-only. Not checked live.
- 2026-11-28 — Conventions page (`/repos/:repoId/conventions`); `SkillBodyEditor` moved to `src/components/skill-body-editor` to be shared by Skills and Conventions.
- 2026-11-29 — M3 Intent card (Overview tab), trace drawer intent block/row, hooks/intent.ts added.
- 2026-11-29 — M3 Smart Diff (client): Files changed groups files by role (`SmartDiffGroup`, `DiffOrderToggle`, `useSmartDiff`) and shows each agent's latest findings in the diff (bar, label, dot, `FindingCard`, end-of-file block); sticky group header (S19) skipped: `PrDetailHeader` is sticky with a wrapping height, so a correct `top` needs measuring. Not checked live; `pnpm build` and e2e were not run (shared `client/.next`).
- 2026-11-29 — Corrects the M3 Smart Diff note above ("Not checked live"): the main session checked it on the dev stack on four real PRs (DanZhul/dev-digest #7 and #1, upstream #273 and #13) — five groups, docs and boilerplate collapsed, lock files in Boilerplate, dot next to the path, bar and label, one card per finding (three on one line), the hide toggle, Original order with no request. Accept / Dismiss were not clicked on real findings (the action cannot be undone in the UI); `pnpm build` and e2e are still not run locally.
- 2026-12-05 — M4 Blast Radius (Overview card, tree/graph, resync, prior PRs): checked live on DanZhul/dev-digest #17 (58 symbols, capped at 20 callers) before the dev .next broke; caller-less symbols now fold into one line because a large PR rendered dozens of empty sections.

- 2026-12-06 — Built M5 Project Context Folder (client) through `/run-plan`: `components/context-docs` panel, agent and skill Context tabs, `lib/hooks/context.ts`, `lib/list-order.ts`, trace drawer per-document tokens/status/commit. Unit lanes green; `pnpm build` and e2e flows 03/08 not run (dev stack was up).

- 2026-12-06 — Built the Project Context page (SPEC-02, client) through `/run-plan`: sidebar entry with `aria-current`, `/repos/:repoId/context` with a document tree, filter, Markdown preview, `?path=` selection, Refresh and "Used by N agents"; list helpers moved to `src/lib/context-docs.ts`. Unit lanes green; `pnpm build` and e2e not run (dev stack was up).
- 2026-12-06 — PR Brief block (M5, SPEC-03): `PrBriefCard` above the Intent and Blast radius cards, and a `?tab=diff&file=&line=` deep link with a `focus` prop on the shared diff viewer.
- 2026-12-06 — Project Context page restyled to the N6 design (look only): full-height side panel, repo name in the breadcrumb, document header bar, document typography.
- 2026-12-13 — Built the L06 eval pipeline (M6, SPEC-04, client): case editor drawer, FindingCard "Turn into eval case", agent Evals tab, shared runs table + compare/promote modal, `/evals` and `/evals/[agentId]`, sidebar entry. Unit lanes and e2e 9/9 green; `pnpm build` not run (dev stack was up).
- 2026-12-20 — SPEC-06 Export to CI: CI tab and export wizard on the agent page, /ci-runs page, GLOBAL nav section, api.postBlob.
- 2026-12-20 — M7 Multi-Agent Review (SPEC-05) built through run-plan: `FindingCard` and `RunTraceDrawer` moved to `src/components/`, `AgentPicker` replaced `RunReviewDropdown`, new Configure run and results pages; client AC-7 Tab/Space is untested.

## Open Questions

<!-- What is still unresolved. -->
- 2026-12-12 — Context tab 8,000-token warning (client SPEC-01 AC-10a). Reindex route and replacing the attachment tables with arrays were declined because they conflict with SPEC-02 D6 and SPEC-01 per-repo attachments.
