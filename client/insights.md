# client — insights

Lessons for anyone working in `client/`.
Written through the `engineering-insights` skill (`.claude/skills/engineering-insights/SKILL.md`).

- **Append-only during tasks:** add a new entry at the end of the right section; never rewrite or delete existing entries. Stale entries are fixed or removed only in an explicit prune (`/insights-prune` skill, run by the user), committed on its own.
- **No duplicates:** grep every `insights.md` and `CLAUDE.md` first. A pitfall that bites twice becomes one line under **Gotchas** in `CLAUDE.md`.
- **Entry:** `### YYYY-MM-DD — title`, then **Where:** (`path:LINE` (`symbol`), or `n/a — <reason>`), **Symptom**, **Cause**, **Do instead**. Older entries use **Fix / status**.
- **Trust:** entries are hints, partly written by an LLM. Verify against the code before relying on one.

## What Works
<!-- Approaches and solutions that proved effective here. -->

## What Doesn't Work
<!-- Dead ends, rejected approaches, antipatterns: what was tried, why it failed, what to do instead. Most valuable section. -->

### 2026-11-21 — mixing `border` shorthand with `borderColor` in inline styles
**Where:** `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingCard/styles.ts:5` (`s.card`)
**Symptom:** toggled button keeps a stale border; console warns "Removing borderColor … border … can lead to styling bugs". jsdom tests pass.
**Cause:** React removes the longhand on re-render; the browser falls back to the shorthand's color (`currentColor`).
**Do instead:** never mix `border`/`borderLeft*` shorthands with longhands in inline styles; use `borderWidth`/`borderStyle`/`borderColor` only. Verify toggled styles in a real browser. `FindingCard/styles.ts` now follows this (all longhands).

### 2026-11-22 — absolute-positioned popovers inside the PR list get clipped
**Where:** `client/src/app/repos/[repoId]/pulls/styles.ts:86` (`tableCard`), `client/src/components/anchored-popover/AnchoredPopover.tsx:20` (`AnchoredPopover`)
**Symptom:** the FINDINGS popover / COST tooltip is cut off on the last rows and on a one-PR list; jsdom tests pass.
**Cause:** `tableCard` has `overflow: hidden` (for its rounded corners), which clips any `position: absolute` child.
**Do instead:** render row popovers through `AnchoredPopover` (portal to `<body>`, `position: fixed`, flips up, caps height). Keep `onClick={e => e.stopPropagation()}` on it: React events still bubble through the portal to the row link. Check the last row in a real browser.

### 2026-11-29 — snapshot rollback is wrong for scoped optimistic mutations
**Where:** `client/src/lib/hooks/conventions.ts` (`useUpdateConvention`)
**Symptom:** with the API down, Accept then Reject left the unsaved `accepted` on screen; a test whose GET never fails or never resolves did not show it.
**Cause:** TanStack Query 5.108 `scope` queues only `mutationFn`; `onMutate` of a queued mutation runs at once, so its `previous` snapshot already holds the earlier optimistic patch.
**Do instead:** keep the last server-confirmed row per id and re-apply the still-pending patches on settle (`confirmedRows`). In tests, hold the PATCHes and make the refetch GET fail.

## Codebase Patterns
<!-- Conventions and architecture decisions that are not obvious from the code. -->

### 2026-11-21 — failed runs report 0/0 tokens, not null
**Where:** `server/src/modules/reviews/run-executor.ts` (`RunExecutor.executeRuns`, `RunExecutor.runOneAgent`), `client/src/components/run-cost-badge/RunCostBadge.tsx:41` (`InlineCost noUsage`)
**Symptom:** a failed or cancelled run's cost badge read "0 tok · —".
**Cause:** `run-executor.ts` failure paths persist `tokensIn: 0, tokensOut: 0` with `costUsd: null`.
**Do instead:** treat `!tokens_in && !tokens_out` as "no usage" (see `src/components/run-cost-badge/RunCostBadge.tsx`); only `cost_usd == null` means unknown cost, never render it as `$0.00`.

### 2026-11-21 — vendored `SeverityBadge` has hard-coded English labels
**Where:** `client/src/vendor/ui/primitives/Badge.tsx` (`SeverityBadge`), `client/src/vendor/ui/primitives/tokens.ts:3` (`Severity`)
**Symptom:** `SeverityBadge` renders `SEV.label` (English), which bypasses next-intl.
**Cause:** vendored design system predates i18n here.
**Do instead:** use `compact` (icon + count) and put the label from `messages/` next to it. Use the 3-value `Severity` from `@devdigest/shared`, not `@devdigest/ui`'s (has `INFO`).

### 2026-11-25 — `react-best-practices` skill contradicts client conventions in places
**Where:** `.claude/skills/react-best-practices/SKILL.md:24` (Container/presentational), `.claude/skills/react-best-practices/SKILL.md:117` (Tailwind, no `style={}`), `.claude/skills/react-best-practices/SKILL.md:153` (Vite `manualChunks`), `.claude/skills/react-best-practices/SKILL.md:156` (Axios)
**Symptom:** following the skill literally pushes Tailwind-only styling, Axios instances, Vite chunking and container/presentational splits into `client/`.
**Cause:** the skill is generic (Vite + Axios + Tailwind). Here styles live in `styles.ts` + `@devdigest/ui` CSS variables, the network goes through `lib/api.ts` `apiFetch`, and the bundler is Next. Dan Abramov retracted container/presentational in 2019.
**Do instead:** when the skill and `client/CLAUDE.md` disagree, `client/CLAUDE.md` wins. Code organization rules now live in the `frontend-architecture` skill (see `docs/adr/0002-frontend-architecture-for-client.md`).

### 2026-11-21 — `FindingCard.defaultExpanded` is read only on mount
**Where:** `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingCard/FindingCard.tsx:44` (`FindingCard`), `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/FindingsPanel.tsx:81` (`FindingsPanel`, list `key`)
**Symptom:** after filtering `FindingsPanel`, the first card of the new list stayed collapsed.
**Cause:** `FindingCard` copies `defaultExpanded` into state once; filtered lists reuse already-mounted cards (`key={f.id}`).
**Do instead:** key the list container by the filter state (`key={`${severity ?? "all"}:${hideLow}`}` in `FindingsPanel.tsx`) so cards remount and the first one opens.

### 2026-11-29 — master-detail state must live in the segment layout
**Where:** `client/src/app/agents/layout.tsx:9` (`AgentsLayout`)
**Symptom:** a list or editor rendered by both `/x/page.tsx` and `/x/[id]/page.tsx` is a different component on each route, so its local state is lost when a tab link moves from `/x` to `/x/:id`.
**Cause:** App Router mounts a new page tree per route segment; only the shared layout persists.
**Do instead:** render the list and the editor pane from the segment `layout.tsx` and let both pages return `null`, as `/agents` does; key the editor by id so edits do not leak between items.

### 2026-11-29 — showing `list[0]` by default lets a refetch swap a keyed editor
**Where:** `client/src/app/agents/_components/AgentsLayout/AgentsLayout.tsx:34` (`pickAgentId`)
**Symptom:** on `/agents`, saving or toggling an agent could remount the editor with another agent and drop unsaved edits.
**Cause:** the shown agent was `agents[0]` on every render, the API list had no order, and the editor is keyed by agent id.
**Do instead:** hold the picked id while it stays in the list (`pickAgentId`), and give list endpoints a stable order.

### 2026-11-29 — a layout-owned dialog reaches route pages only through context
**Where:** `client/src/app/skills/_components/open-import.ts:9` (`useOpenImport`)
**Symptom:** a page and its layout each kept their own state and copy of the import modal.
**Cause:** an App Router layout cannot pass props to the pages it renders.
**Do instead:** own the dialog in the layout and expose its opener through a context, as `useOpenImport` does.

### 2026-11-29 — `Modal` listens for keys on `document`
**Where:** `client/src/vendor/ui/kit/useDialogFocus.ts:25` (`useDialogFocus`)
**Symptom:** a child's own Escape would also close the dialog; a dialog opened from a `Dropdown` item does not restore focus.
**Cause:** the hook handles any keydown the child did not `preventDefault()`, and the menu item that opened the dialog is already unmounted.
**Do instead:** call `preventDefault()` in a child that uses Escape. Focus restore for menu-opened dialogs has to be solved in `Dropdown` (not done).

### 2026-11-29 — `RunStatus.onDone` fires only while the Findings tab is mounted
**Where:** `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsTab/FindingsTab.tsx:99` (`RunStatus`), `client/src/lib/hooks/reviews.ts` (`useOnRunSettled`)
**Symptom:** a run that ended while another PR tab was open left findings stale until a reload.
**Cause:** tabs are unmounted when hidden, so the SSE-based `onDone` never ran.
**Do instead:** put run-completion invalidation in `refreshAfterRun` (PR `page.tsx`); `useOnRunSettled` triggers it from the page-level active-runs poll. Add new run-dependent query keys there.

### 2026-11-30 — sticky content on the PR page must offset by the published header height
**Where:** `client/src/app/repos/[repoId]/pulls/[number]/_components/PrDetailHeader/usePublishHeight.ts` (`usePublishHeight`), `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/styles.ts:29` (`header`)
**Symptom:** a second sticky element with `top: 0` slides under the sticky PR header, whose height changes with width and the merged/closed banner (about 144 to 411 px).
**Cause:** both stick inside the same scroll container (`main`).
**Do instead:** use `top: var(--pr-header-height, 0px)` with a `zIndex` below the header's 5; never hard-code the height.

### 2026-12-06 — `src/test/render.tsx` lists message namespaces explicitly
**Where:** `client/src/test/render.tsx:21` (`renderWithProviders`, `messages={{ … }}`)
**Symptom:** a new card using `useTranslations("blast")` renders `MISSING_MESSAGE` keys in component tests, although `messages/en/blast.json` exists and Next loads it by itself (`i18n/request.ts`).
**Cause:** the test harness imports each JSON file by hand; nothing picks up new files.
**Do instead:** import the new `messages/en/<area>.json` into the harness and add it to the `messages` object.

## Tool & Library Notes
<!-- Dependency and tooling quirks: name the package and version. -->

### 2026-11-29 — `next build` in client/ clobbers a running `next dev`
**Where:** n/a — Next.js 15 build output dir (`client/.next`), shared by `next dev` and `next build`
**Symptom:** risk of breaking the dev server another session runs on :3000 when you only want to verify a production build.
**Cause:** both commands write `client/.next`.
**Do instead:** while dev is running, build a copy: `rsync -a --exclude node_modules --exclude .next client/ <scratch>/client/`, symlink `client/node_modules` into it, then `npx next build` there.

### 2026-11-29 — Browser-pane mouse drag does not start HTML5 drag-and-drop
**Where:** `client/src/app/agents/_components/AgentEditor/_components/SkillsTab/_components/SkillRow/SkillRow.tsx:65` (`onDragStart`)
**Symptom:** `computer` `left_click_drag` on a `draggable` handle changes nothing, which looks like broken reorder.
**Cause:** the synthetic mouse drag fired no `dragstart`; dispatching `DragEvent`s with a shared `DataTransfer` from `javascript_tool` reorders correctly.
**Do instead:** test the handlers with dispatched `dragstart` → `dragover` → `drop` (await a re-render between them), and ask the user to try a real mouse drag.

### 2026-11-29 — `Markdown` headings, lists and code blocks need explicit CSS
**Where:** `client/src/vendor/ui/styles.css:301` (`.dd-md`), `client/src/vendor/ui/primitives/Markdown.tsx` (`Markdown`)
**Symptom:** multi-section markdown rendered flat: no heading sizes or bullets, fenced code as one inline pill per line. jsdom tests pass.
**Cause:** Tailwind's preflight resets these elements and `Markdown` styles only inline nodes.
**Do instead:** block styles live under `.dd-md` in `styles.css`; extend them there and check in a real browser.

## Recurring Errors & Fixes
<!-- Error message or symptom → cause → exact fix. -->

### 2026-11-21 — `Module not found: Can't resolve './contracts/findings.js'` in Next dev
**Where:** `client/src/lib/severity.ts` (`SEVERITY_LEVELS`, moved from `FindingsPanel/helpers.ts`), `client/src/lib/shared-imports.test.ts:23` (`are type-only outside vendor/`)
**Symptom:** PR page shows a Build Error from `src/vendor/shared/index.ts`; `pnpm test` and `pnpm typecheck` are green.
**Cause:** a **value** import from `@devdigest/shared` (here `Severity.options` in `FindingsPanel/helpers.ts`) bundles the vendored barrel, whose `./contracts/*.js` specifiers Next's webpack cannot map to `.ts`. Vitest and tsc resolve them, so only the browser breaks.
**Do instead:** import `@devdigest/shared` with `import type` only; keep runtime lists as literals (`as const satisfies readonly Severity[]` + a type-level exhaustiveness check). Guarded by `src/lib/shared-imports.test.ts`.

## Session Notes
<!-- Dated wrap-ups: what changed, what is left. 2–3 lines each. -->

## Open Questions
<!-- Unresolved issues. When one is answered, add a new entry in the right section that cites this title. -->

### 2026-11-21 — `vendor/shared` has drifted from the server copy
**Where:** `client/src/vendor/shared/adapters.ts:77` (`LLMProvider.id`), `server/src/vendor/shared/adapters.ts:83` (`LLMProvider.id`)
**Symptom:** `client/src/vendor/shared` lacks `'openrouter'` in `LLMProvider.id`, `sessionId`, `GitClient.sync` / `diffNameOnly`, `GitHubClient.commitFiles` / `findOpenPr`, and parts of `eval-ci`, `knowledge`, `productionize`, `trace`.
**Cause:** the two copies are maintained by hand; server changes were not mirrored.
**Fix / status:** open. Compare with `diff -r ../server/src/vendor/shared src/vendor/shared` before relying on a contract.

### 2026-11-29 — `RunTraceDrawer` live-log path is unreachable
**Where:** `client/src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/RunTraceDrawer.tsx:27` (`running`), `client/src/app/repos/[repoId]/pulls/[number]/page.tsx:195` (`<RunTraceDrawer`)
**Symptom:** opening the trace of an in-flight run shows only the persisted log; the SSE live log never streams in the drawer.
**Cause:** the only caller never passes `running`, so it defaults to `false` and `useRunEvents` gets `[]`.
**Fix / status:** open. Decide whether to pass `running={liveRunIds.includes(traceRunId)}` from the page or drop the prop.
