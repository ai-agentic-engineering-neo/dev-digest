# client — INSIGHTS

Append-only log of non-obvious things learned. Read before working, write only what is new.
Entry: `YYYY-MM-DD — claim — why / what to do (`path` · `symbol`)`. No line numbers.

## What Works
<!-- Approaches that succeeded after alternatives were weighed or tried. -->

## What Doesn't Work
<!-- Dead ends and antipatterns, with the reason. Most valuable section. -->

## Codebase Patterns
<!-- Conventions and architecture decisions not obvious from a single file. -->

- 2026-11-19 — Per-run finding filters live in `FindingsPanel` (state + `visibleFindings` in `helpers.ts`), not in `ReviewRunAccordion`; accept/dismiss invalidates `["reviews", prId]`, so counts derived via `useMemo` from the `findings` prop stay in sync with no extra wiring (`FindingsPanel/helpers.ts` · `countBySeverity`).

- 2026-11-19 — `src/vendor/shared` has drifted from `server/src/vendor/shared` — diff both before editing contracts.
- 2026-11-19 — `/onboarding` route is only "add repo"; the real Onboarding generator is milestone M5.
- 2026-11-19 — Run-trace drawer strings use next-intl namespace `runs` (`messages/en/runs.json`), while the PR list, timeline and verdict banner use `prReview` — check `useTranslations(...)` in the component before adding a key (`RunTraceDrawer/_components/TraceBody`).

- 2026-11-19 — The brief says the PR-list findings icons/popover and Timeline severity icons already exist, but this branch has neither (`RunHistory.tsx` printed only "N finding(s)"); `RunSummary` carries totals only, so per-severity data must come from `ReviewRecord.findings` matched by `run_id` (`FindingsTab` · `findingsByRun`, `RunHistory/RunFindingsHover.tsx`).

- 2026-11-19 — Findings hover is a shared component rendered in a portal with fixed position (the PR list `tableCard` is `overflow: hidden` and would clip an absolutely-positioned popover); PR list data comes from `PrMeta.findings` (also changed in `server/`) (`pulls/_components/FindingsHover`).

- 2026-11-23 — `SkillEditorModal` now lives in `src/components/skill-editor-modal/` (used by Skills and Conventions) and takes `initial/source/evidenceFiles/submitLabel/banner`; it sends `enabled` only when toggled off because `SkillEditorModal.test.tsx` pins the exact create payload.
- 2026-11-23 — The `@devdigest/ui` `Icon` map has no `Pencil`; use `Edit` (alias) or `tsc` fails with TS2322 on `icon=` (`vendor/ui/icons.tsx`).

- 2026-11-23 — Skill Config/Preview/Versioning live in the right-hand `SkillPanel` on `/skills`, NOT a `/skills/:id` page (deliberately removed): the panel is re-keyed per skill (`key={selected.id}`) so tab and form state reset on selection (`app/skills/_components/SkillsView/_components/SkillPanel`).

- 2026-11-26 — `ConfigTab` resets its form by remounting on `key={skill.version}`, not by a prop-sync effect (which wiped drafts when the card toggle refetched the list); name/description/type edits made elsewhere don't bump the version, so an open form won't follow them (`SkillPanel/_components/ConfigTab`).
- 2026-11-27 — Severity sort weight lives only in `src/lib/severity.ts` and "a run finished" detection only in `src/lib/hooks/run-settled.ts` — reuse them instead of adding copies (`SEVERITY_RANK`, `useOnRunSettled`).
- 2026-12-09 — A test nested at `_components/X/_components/Y/` needs one more `"../"` per nesting level to reach `messages/en/eval.json` (11 for `PromoteConfirm.test.tsx`) — count the levels instead of copying a sibling's path (`CompareModal/_components/PromoteConfirm`).
- 2026-12-14 — `groupFindings` in `vendor/shared/grouping.ts` is the first runtime (non-type) export of `@devdigest/shared` used by the client; `next build` compiled it for the PR page, but it was never opened in a browser, so check `?tab=findings` in `next dev` after touching the shared index (`FindingsTab/_components/GroupedFindings`).

## Tool & Library Notes
<!-- Dependency / CLI quirks, versions. -->

- 2026-11-19 — `pnpm test` / `pnpm typecheck` can fail with `ERR_PNPM_VERIFY_DEPS_BEFORE_RUN` (pnpm ignores the `pnpm` field in `package.json`; env `npm_config_verify_deps_before_run=false` does not help) — run `./node_modules/.bin/vitest run` and `./node_modules/.bin/tsc --noEmit` directly, with node on PATH (nvm node is not on the agent shell PATH) (`client/package.json`).

- 2026-11-23 — In tests `FormField` labels are not linked to inputs (find by placeholder/display value, not `getByLabelText`) and `Toggle` is `role="switch"` with no accessible name; native DnD works under jsdom with `fireEvent.dragStart/dragOver/drop` if code uses `e.dataTransfer?.` (`SkillsTab`, `SkillCard`).
- 2026-11-23 — `@devdigest/ui` `Tabs` renders plain `<button>`s (no `role="tab"`) and draws its own bottom border: query tabs with `getByRole("button")` and don't add a second border around it (`vendor/ui/kit/Tabs.tsx`).
- 2026-11-27 — `@testing-library/user-event` is not installed — write interaction tests with `fireEvent` (`client/package.json`).
- 2026-11-27 — The seeded `acme/payments-api` PR #482 has no `patch` text, so inline findings there only ever show in the "outside the diff" block — check line anchoring on a real imported PR (`components/diff-viewer/FileCard`).
- 2026-12-03 — A query-level `retry` function overrides the test `QueryClient`'s `retry: false`, so error-state tests wait ~1 s per retry: retry only network errors and treat HTTP errors (409 `repo_not_ready`) as final (`lib/hooks/context-docs.ts`).
- 2026-11-30 — The PR page scrolls in an inner container, so a headless `captureBeyondViewport` screenshot comes out blank; use a tall viewport plus `scrollIntoView()`. `agent-browser` is not installed locally, but headless Chrome over CDP from Node 22 works (`pulls/[number]/page.tsx`).

- 2026-12-04 — jsdom has no `Element.prototype.scrollIntoView`: assign a `vi.fn()` in the test and call `el.scrollIntoView?.()` in code; `spy.mock.contexts` gives the element the call was made on (`components/diff-viewer/FileCard/FileCard.test.tsx`).
- 2026-12-04 — vitest's path filter does not match directories containing brackets such as `[repoId]`; pass a plain substring (`vitest run OverviewTab`) instead of the path.
- 2026-12-04 — `@devdigest/ui` `Skeleton` takes no `aria-label`: wrap it in `<div role="status" aria-label=…>`; `RunCostBadge` reads the `prReview` namespace, so a test that renders `BriefMeta` needs both `brief` and `prReview` messages (`PrBriefCard/_components/BriefMeta`).
- 2026-12-04 — Never put a clickable child (file link) inside a `role="button"` disclosure row such as `BriefRisks`: the click toggles the row and nests buttons — render links in a sibling block (`PrBriefCard/_components/BriefRisks/BriefRisks.tsx`).
- 2026-12-03 — `apiFetch` wraps network failures in `ApiError` with status 0 (code `network_error`), so a "retry only non-ApiError" rule never retries a real network failure — check `status === 0` if a retry is wanted (`lib/hooks/onboarding.ts` · `retryNetworkOnly`).
- 2026-12-03 — A `MermaidDiagram` click test must `await act(async () => {})` after the SVG appears: the `ok` state commit attaches the delegated click listener and `waitFor` on the DOM can return before it (`components/mermaid-diagram/MermaidDiagram.test.tsx`).
- 2026-12-03 — next-intl `t()` does not take a ReactNode value; to style part of a message use `t.rich` with a tag such as `<name>{repo}</name>` (`tour/_components/OnboardingTourView`).
- 2026-12-09 — Adding a child that uses data hooks to the shared `FindingCard` breaks every parent suite that mocks `@/lib/hooks/*` partially (`FindingsPanel`, `DiffTab`, `InlineFinding`) — mock the child module in those suites (`vi.mock("…/EvalCaseAction")`) instead of widening each hook mock (`FindingCard/_components/EvalCaseAction`).
- 2026-12-09 — Recharts `ResponsiveContainer` renders nothing under jsdom, so chart behaviour is only testable as pure helpers; keep row building and markers in `helpers.ts` (`app/eval/agents/[id]/…/TrendChart` · `trendRows`, `datasetChangeIndexes`). `vendor/ui` `LineChart` cannot show null gaps or custom markers, which is why TrendChart uses Recharts directly.
- 2026-12-09 — `@devdigest/ui` has no `Circle` icon; use `Dot` (`vendor/ui/icons.tsx`).
- 2026-12-10 — next-intl messages treat `{` as ICU syntax, so a placeholder like `{ "a": 1 }` in `client/messages/en/*.json` breaks formatting — use plain text (`skillEvals` paste placeholder).
- 2026-12-14 — A zip-download test that stubs `URL.createObjectURL` must also stub `HTMLAnchorElement.prototype.click`, or jsdom logs "Not implemented: navigation"; `Modal` portals to `document.body`, so `screen` still finds its content (`ExportCiWizard/ExportCiWizard.test.tsx`).

## Recurring Errors & Fixes
<!-- `exact error text` — cause — fix. -->
- 2026-11-23 — `tsc` reports `.next/types/validator.ts: TS2344 '"/skills/[id]"' does not satisfy the constraint 'AppRoutes'` right after adding a route while `next dev` runs — cause: generated route types lag behind — fix: wait a few seconds and re-run `tsc --noEmit`; after DELETING a route, `next dev` keeps `.next/types/app/<route>/page.ts` and tsc fails with TS2307 — remove that generated folder.

- 2026-12-03 — `Module not found: Can't resolve './contracts/findings.js'` in `src/vendor/shared/index.ts` — cause: `vendor/shared` re-exports `.js` paths for `.ts` files (NodeNext style) and until Project Context every client import of `@devdigest/shared` was type-only, so webpack never loaded it; `tsc` and vitest resolve it, so checks stay green — fix: `webpack.resolve.extensionAlias` `.js` → `.ts/.tsx/.js` in `next.config.mjs`; after changing it restart `next dev`, and verify any new runtime import of `@devdigest/shared` in a real `next dev`/`build`, not only `tsc`.

## Session Notes
<!-- ### YYYY-MM-DD — task, then 1–3 bullets of what was added. -->

### 2026-11-19 — Severity counters + filter in FindingsPanel
- Added the pnpm verify-deps / PATH workaround for running client tests.
- Added where per-run filters live and that Timeline/PR-list findings hovers are not pre-built.

### 2026-11-19 — Run Cost Badge UI
- Added the `runs` vs `prReview` i18n namespace split (the drawer COST label lives in `runs.json`).

### 2026-11-23 — Skills UI (M2)
- Added test quirks for FormField/Toggle and jsdom drag-and-drop; the RunTraceDrawer "Prompt assembly" section is collapsed by default, so click it before asserting token counts.

### 2026-11-23 — Conventions page
- Added the SkillEditorModal move/extension and the `Edit` icon name.

### 2026-11-23 — Skill page `/skills/:id`
- Added `Tabs` test/markup quirk and the stale `.next/types` tsc error.

### 2026-11-23 — Skill tabs moved into the side panel
- Removed `/skills/:id`; noted the re-key behaviour and the stale generated route types after deleting a route.

### 2026-11-26 — ConfigTab prop-sync fix
- Added how the form resets and what it deliberately does not follow.

### 2026-11-27 — Smart Diff
- Added the missing user-event dependency and the patch-less seed PR trap. Spec: `server/specs/05-smart-diff.md`.

### 2026-12-03 — Project Context UI
- Added the retry-vs-test-client gotcha. Spec: `specs/2026-12-03-project-context.md`.

### 2026-12-04 — PR Brief UI (plan `specs/2026-12-04-pr-brief.plan.md`)
- Added jsdom `scrollIntoView`, bracket-path vitest filter, `Skeleton`/`RunCostBadge` test notes and the no-clickable-child-in-disclosure-row rule.

### 2026-12-09 — Eval pipeline UI (plan `specs/2026-12-09-eval-pipeline.plan.md`)
- Added the FindingCard child-mock rule, the Recharts/jsdom limit and the missing `Circle` icon.

### 2026-12-09 — Eval promote run (plan `specs/2026-12-09-eval-promote-run.plan.md`)
- Added the nested messages-path depth note.

### 2026-12-10 — sdd-run skill-evals
- Skill evals run: ICU `{` in message files.

### 2026-12-14 — sdd-run agent CI export (plan `specs/2026-12-14-agent-ci-export.plan.md`)
- Added the jsdom zip-download stub rule.

## Open Questions
<!-- - [ ] YYYY-MM-DD — question — look at: … -->
