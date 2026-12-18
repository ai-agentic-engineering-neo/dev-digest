# Insights

Lessons learned in this package: traps, non-obvious behaviour, approaches that
failed and why. Read before changing non-trivial code here. Maintained by the
`engineering-insights` skill (`.claude/skills/engineering-insights/SKILL.md`).
Append-only: newest at the bottom of each section. Corrections go in as
`> **Superseded YYYY-MM-DD:** …`, never as deletions.

Entry format (Session Notes and Open Questions are `- YYYY-MM-DD — …` one-liners):

```
### YYYY-MM-DD — short imperative title
**Insight:** symptom + root cause — what is non-obvious
**Rule:** ALWAYS/NEVER <action> — because <reason>
**Evidence:** path/to/file.ts → symbolName() | test name | command
```

Only add an entry if it is non-obvious from reading the code, specific, and
actionable cold.

---

## What Works

### 2026-11-26 — Test optimistic rollback with a never-resolving refetch
**Insight:** After an optimistic mutation fails, `onSettled` refetches and restores server state, so a rollback test passes even if `onError` restores nothing.
**Rule:** ALWAYS make `api.get` after the first load return a never-resolving promise in rollback tests — because otherwise the refetch masks a broken `onError`.
**Evidence:** `AgentEditor/_components/SkillsTab/SkillsTab.test.tsx` → "rolls back the optimistic attach…" | `client/src/lib/hooks/agents.ts` → `useSetAgentSkills()`

### 2026-12-02 — Wrap diff-viewer tests via render's wrapper option
**Insight:** diff-viewer components read only the `shell` messages namespace; wrapping `NextIntlClientProvider` inline in the JSX loses the provider on `rerender`, while RTL's `wrapper` option keeps it.
**Rule:** ALWAYS use `client/src/components/diff-viewer/test-utils.tsx` (`wrapper`-based) for diff-viewer tests, and hover the row wrapper (parent of the line-row div) to reveal the composer "+" — because inline providers break `rerender` and `mouseEnter` on the inner row shows nothing.
**Evidence:** `client/src/components/diff-viewer/test-utils.tsx` | test `InlineComposer/InlineComposer.test.tsx`, `slots.test.tsx`

## What Doesn't Work

### 2026-11-21 — toFixed after 2-significant-digit rounding pads the design's USD values
**Insight:** Rounding a cost to 2 significant digits and printing with `toFixed(decimals)` yields `$0.060` for 0.06, while the design shows `$0.06` (and `$0.0013`, `$0.014`); `0.0999` also carries into `$0.10`.
**Rule:** ALWAYS format run cost only through `formatUsd()` in `client/src/lib/format.ts` (`toPrecision(2)` then trim zeros past the 2nd decimal) — because ad-hoc `toFixed` breaks the agreed table in `docs/specs/m1-run-cost/SPEC.md` §5.1.
**Evidence:** `client/src/lib/format.ts` → `formatUsd()`; test `src/lib/format.test.ts` "0.06 → $0.06"

### 2026-11-25 — Awaiting mutateAsync in a click handler without catch
**Insight:** `CreateAgentModal.submit` awaited `create.mutateAsync` with no `catch`, so a failed create raised an unhandled promise rejection (vitest fails the run on it) even though the global `MutationCache` toast already reports the error.
**Rule:** ALWAYS wrap `await mutation.mutateAsync(...)` in event handlers with `try/catch` and return early — because the error is shown by `lib/providers.tsx` and the rejection otherwise escapes.
**Evidence:** `CreateAgentModal.tsx` → `submit` | test `CreateAgentModal.test.tsx` "does not navigate when creation fails"

### 2026-11-26 — Per-query retry overrides on hooks
**Insight:** Adding `retry: (n, e) => …` to `useSkill` (skip retry on 404) overrode the test QueryClient's `retry: false`, so the 500 case waited a real ~1 s backoff and `SkillDetail.test.tsx` "load error with retry" timed out.
**Rule:** NEVER set `retry` on an individual hook — because it beats the test client's default and makes error-state tests slow/flaky; change retry policy centrally in `lib/providers.tsx` if needed.
**Evidence:** `client/src/lib/hooks/skills.ts` → `useSkill()` | test `SkillDetail > shows a load error with retry for other failures`

### 2026-11-26 — A plain-object route in mockFetch cannot fail
**Insight:** In `app/skills/_components/test-utils.tsx` `mockFetch`, a route given as an object is sent as the BODY with status 200; `{ status: 409, body: … }` therefore "succeeds" and the component receives `{status, body}` as data (here: `name` undefined → crash in `isValidSkillName`).
**Rule:** ALWAYS give error (and non-200) routes as functions: `"POST /x": () => ({ status: 409, body: {...} })` — because only the function form is read for `status`.
**Evidence:** `client/src/app/skills/_components/test-utils.tsx` → `mockFetch()` | `CreateSkillFromConventionsModal.test.tsx` "on 409 says the name is taken"

### 2026-11-26 — Invalidating the suggestions list after each link empties the open dialog
**Insight:** `useLinkAgentSkill` first invalidated `queryKeys.agentSuggestions(skillId)` normally; the active dialog refetched after every successful POST and the server (which excludes already-linked agents) returned a shorter list, so on a partial failure the "Linked" rows vanished. The RTL test missed it because a plain-object `mockFetch` route returns the same list forever.
**Rule:** ALWAYS invalidate a list that an open dialog iterates with `refetchType: "none"` and mock it as a stateful function that drops linked items like the server — because a normal invalidate refetches active observers at once and a static mock cannot reveal it.
**Evidence:** `client/src/lib/hooks/agents.ts` → `useLinkAgentSkill()` | test `AgentSuggestionsDialog.test.tsx` "a failed link keeps the dialog…" (fails without `refetchType: "none"`)

### 2026-12-02 — In DiffTab tests, waiting on a file name doesn't prove reviews loaded
**Insight:** File names in the Files changed tab render from `useSmartDiff` alone, so `waitFor(getByText("src/a.ts"))` settles before `GET /pulls/:id/reviews` is applied; a following `queryByText(...).not.toBeInTheDocument()` passes even with the head_sha filter removed (pr-self-review W1).
**Rule:** ALWAYS pair a "finding is hidden" assertion with a positive control in the same render (a second, SHA-matched review whose finding must appear) and `await findByText` on it first — because only a visible finding proves `usePrReviews` data was loaded and filtered.
**Evidence:** `DiffTab.test.tsx` → "never shows findings of a review whose head_sha is NULL"; mutant `.filter(() => true)` in `helpers.ts` → `selectRelevantFindings()` makes it fail

### 2026-12-05 — Match the design mock's interaction, not only its layout
**Insight:** The Blast radius Graph was built as an inline Tree|Graph toggle, but the mock opens it as a full-screen dialog with a legend and a close button; it was only caught when the user compared the running UI to the screenshots.
**Rule:** ALWAYS list each mock's interactions (modal, toggle, close, empty-state actions) as acceptance items and check them against the running UI — because layout-only parity hides behaviour gaps.
**Evidence:** `BlastRadiusCard/_components/GraphOverlay/GraphOverlay.tsx` → `GraphOverlay`; test `opens the graph as a full-screen dialog`

## Codebase Patterns

### 2026-11-21 — Keep shared src/components free of their own i18n namespace
**Insight:** Each component test mounts `NextIntlClientProvider` with only its feature's namespace (`RunHistory` and `VerdictBanner` → `prReview`, `RunTraceDrawer` → `runs`), so a shared child calling `useTranslations("x")` breaks every parent test that doesn't load `x`.
**Rule:** ALWAYS make components in `client/src/components/*` emit no words (or take strings as props) and put labels in the parent's namespace — because the shared `RunCostBadge` renders inside four features with different namespaces.
**Evidence:** `client/src/components/run-cost-badge/RunCostBadge.tsx` → `RunCostBadge`; `RunHistory.test.tsx` → `renderRuns()`; key `prReview.timeline.tokens`

### 2026-11-22 — Iterate severity levels from the contract, not from SEV
**Insight:** `SEV` in `@devdigest/ui` (`vendor/ui/primitives/tokens.ts`) has 4 keys incl. `INFO`, and `SEVERITY_ORDER` keeps `INFO` too, but the Zod `Severity` contract has only CRITICAL/WARNING/SUGGESTION — `Object.keys(SEV)` renders a phantom "INFO" level.
**Rule:** ALWAYS loop over `SEVERITY_LEVELS` and use `SEV[lvl]` only as a color lookup — because the contract, not the palette, defines which levels exist.
**Evidence:** `FindingsPanel/constants.ts` → `SEVERITY_LEVELS`; `FindingsPanel/helpers.ts` → `countBySeverity()`, `visibleLevels()`

### 2026-11-22 — Use var(--bg-primary) as text on a SEV-filled surface
**Insight:** The design system has no text-on-color token; `Button` primary hard-codes `#fff`, which `client/CLAUDE.md` forbids in components. The user chose `var(--bg-primary)` (dark in dark theme, white in light) for the filled active severity chip.
**Rule:** ALWAYS put `var(--bg-primary)` as text color on a background of `SEV[lvl].c` — because it is a theme token and was the agreed choice over `#fff`.
**Evidence:** `FindingsPanel/styles.ts` → `severityChip()`; `client/specs/m1-severity-filter/SPEC.md` §3 Look

### 2026-11-25 — Use the @/ alias in new imports despite existing ../../../ chains
**Insight:** About 30 files under `client/src` import shared code via `../../../`+ chains although `tsconfig.json` maps `@/*` → `./src/*`; copying a neighbour's import spreads the debt.
**Rule:** ALWAYS write `@/lib/...` for imports leaving the component folder and import hooks from the domain file (`@/lib/hooks/agents`), not the `export *` barrel `src/lib/hooks/index.ts` — because deep chains break on moves and aggregate barrels invite cycles; fix chains only in files you touch.
**Evidence:** `src/app/agents/_components/AgentCard/AgentCard.tsx` → `useDeleteAgent` import | `grep -rlE 'from "(\.\./){3,}' client/src`

### 2026-11-25 — Client contract copy lacks openrouter and newer schemas
**Insight:** `client/src/vendor/shared` has drifted functionally from the server copy: `LLMProvider.id` and the `productionize.ts` provider enum lack `'openrouter'`, and `AgentVersionConfig`, `AgentManifest`, `CommitFile` are missing — while the UI already sends `provider: "openrouter"`.
**Rule:** ALWAYS run `diff -rq server/src/vendor/shared client/src/vendor/shared` after touching a contract and copy server → client — because typecheck passes on the stale copy, so drift is silent.
**Evidence:** `client/src/vendor/shared/adapters.ts` → `LLMProvider` | `SettingsModels.tsx` → `feature_models` | `docs/improvement-plan.md` P0-2

### 2026-11-25 — page.tsx is a server shell; the screen is a client *View
**Insight:** A `'use client'` page cannot export `metadata`, so every route now has a thin server `page.tsx` (`generateMetadata` from `messages/en/meta.json`) rendering one client `_components/<Name>View`; titles come from the URL only (no fetch).
**Rule:** ALWAYS add new routes as server `page.tsx` + client `<Name>View` and give them a `meta.json` title — because the root layout supplies the `%s · DevDigest` template and `noindex`, and a client page would silently drop both.
**Evidence:** `src/app/repos/[repoId]/pulls/[number]/page.tsx` → `generateMetadata` | `src/app/layout.tsx` → `generateMetadata`

### 2026-11-26 — Don't toast mutation errors in components
**Insight:** `lib/providers.tsx` `MutationCache.onError` already toasts every failed mutation; a per-caller `toast.error` shows two toasts.
**Rule:** ALWAYS rely on the global mutation error toast and only add success toasts locally — because a second error toast duplicates it; use mutation `meta` if a custom message is ever needed.
**Evidence:** `client/src/lib/providers.tsx` → `MutationCache` | `AgentEditor/_components/SkillsTab/useSkillsTab.ts`
> **Update 2026-11-27:** a mutation that shows its own error inline (e.g. `useImportSkillUrl`, the 422 reason under the URL field) sets `meta: { inlineError: true }`; `MutationCache.onError` in `lib/providers.tsx` then skips the global toast.

### 2026-11-26 — Status colour tokens are --ok / --warn / --crit
**Insight:** Specs say `--success` / `--warning` / `--danger`, but the theme defines none of them; the semantic tokens are `--ok`, `--warn`, `--crit` (+ `-bg` variants). An undefined var renders as inherited colour with no error.
**Rule:** ALWAYS map spec colour names to `--ok`/`--warn`/`--crit` — because the spec names don't exist and fail silently.
**Evidence:** `client/src/app/skills/_components/SkillDetail/_components/StatsTab/helpers.ts` → `acceptTone()`

### 2026-11-26 — Skills mirror the Agents list (card grid), not master-detail
**Insight:** The first Skills implementation reused `ListDetail` (list on the left, detail on the right) because the designs showed it, but the user wanted the same card-grid page as `/agents` and a full-width detail page, and the Versions tab to show per-version Diff against the PREVIOUS version, inline, with Diff on the current row too.
**Rule:** ALWAYS model a new list page on `AgentsListView` (header + search + Add menu + `repeat(auto-fill, minmax(280px, 1fr))` grid, click → `/<thing>/:id`) unless the user asks for a side list — because the user corrected the layout once already; `ListDetail` stays only for the Agent Editor.
**Evidence:** `client/src/app/skills/_components/SkillsView/SkillsView.tsx`, `SkillDetailView/SkillDetailView.tsx`, `VersionsTab/_components/VersionRow/VersionRow.tsx`; spec `docs/specs/m2-skills/SPEC.md` §3.5, §5.6

### 2026-11-26 — Merge conflicts travel to the Config tab through a never-fetched query
**Insight:** Conflicts from `POST /repos/:id/conventions/skill` (merge) are not stored on the server (plan decision F5); `useCreateSkillFromConventions` puts them at `queryKeys.mergeConflicts(skillId)` and `ConfigTab` reads them with `useMergeConflicts()` (`enabled: false`, `staleTime: Infinity`) after the redirect; clearing writes `[]` so the mounted observer re-renders.
**Rule:** ALWAYS seed that key in tests via `renderWithProviders(ui, qc)` from `app/skills/_components/test-utils` — because the hook never fetches and an empty cache shows no dialog.
**Evidence:** `client/src/lib/hooks/conventions.ts` → `useMergeConflicts()`, `useClearMergeConflicts()` | test `ConfigTab.test.tsx` "after a merge, the conflicts dialog fills the form on Apply"

### 2026-11-26 — Skill delete and rename must invalidate every conventions page
**Insight:** The "in <skill>" badges on `/repos/:id/conventions` come from server-resolved `skill_names` cached under `["conventions", repoId]` (staleTime 30 s); `useDeleteSkill` / `useUpdateSkill` invalidated only skill keys, so a deleted or renamed skill kept its badge after navigating back.
**Rule:** ALWAYS invalidate `queryKeys.conventionsAll()` in a skill mutation that changes a name or removes a skill — because the dependency crosses features (skills → conventions) and no key in the skills hooks mentions it.
**Evidence:** `client/src/lib/hooks/skills.ts` → `useDeleteSkill()`, `useUpdateSkill()` | `lib/hooks/keys.ts` → `conventionsAll` | test `DeleteSkillDialog.test.tsx` "a delete marks every conventions page stale…"

### 2026-11-26 — A dialog opened by a URL flag must clear the flag when it shows nothing
**Insight:** `AgentSuggestionsDialog` returned `null` for an empty list or a failed request, so `?suggest=1` stayed and a reload / Back reopened the dialog outside the create flow; its `onClose` is an inline `router.replace` arrow, new on every render.
**Rule:** ALWAYS call `onClose` once (ref guard + latest-callback ref, effect keyed on the "nothing to show" flag) when a URL-triggered dialog decides not to render, and ignore X / backdrop while its mutation is in flight — because otherwise the flag outlives the flow and a mid-flight close loses the per-row outcomes.
**Evidence:** `client/src/app/skills/_components/AgentSuggestionsDialog/useAgentSuggestionsDialog.ts` → `nothingToShow`, `dismiss` | tests `AgentSuggestionsDialog.test.tsx` "no agent fits…", "while links are in flight…"

### 2026-11-30 — Whole-list PUT editors need a ref guard, not `isPending`
**Insight:** `SettingsIntentSources` PUTs the full allowlist built from the rendered `hosts`; `isPending` only updates on the next render, so a second Enter (or Remove) in the same tick used the stale list and last-write-wins dropped an entry.
**Rule:** ALWAYS serialise read-modify-write mutations with a `useRef` in-flight flag set before `mutateAsync` (released in `finally`) — because `disabled={isPending}` cannot stop two calls inside one render; clear the draft only after success.
**Evidence:** `client/src/app/settings/[section]/_components/SettingsView/_components/SettingsIntentSources/SettingsIntentSources.tsx` → `commit`; sibling `.test.tsx`

### 2026-12-02 — Mirror the server's latest-review rule in Smart Diff finding selection
**Insight:** inline findings, stripes, file dots and group counters come from `usePrReviews`, not from the server's `finding_lines`, so the client must reproduce the server's "latest review per agent" rule exactly or counters disagree with the API.
**Rule:** ALWAYS keep only `kind === "review"`, bucket by `agent_id` (null = own bucket), take `created_at` desc then `id` desc, and only then require `head_sha === pr.head_sha` — because the server SQL does the same (server/INSIGHTS.md) and an older SHA-matched review must not reappear.
**Evidence:** server `server/src/modules/smart-diff/repository.ts` → `findFiles()` | plan §2 "Latest" | client `DiffTab/helpers.ts` → `selectRelevantFindings()` (Stage 2)
> **Update 2026-12-02:** NULL keys diverge from the server: Postgres `DISTINCT ON (r.agent_id)` puts all NULL agent_ids in ONE bucket, but `latestReviewPerAgent()` in `DiffTab/helpers.ts` gives each NULL-agent review its own bucket (`own:${id}`). Latent (NULL-agent reviews are legacy with `head_sha` NULL, never inline); align with the server and pin with a test before relying on NULL agents (server/INSIGHTS.md, same date).
> **Update 2026-12-02:** resolved — client now uses one shared `NULL_AGENT_BUCKET` (user-approved semantics), pinned by helpers.test "all NULL-agent reviews share ONE bucket" and server it-test "NULL-agent reviews share ONE bucket".

### 2026-12-02 — [REVIEW NEEDED] Group-level expand-all needs FileCard, not DiffViewer
**Insight:** `DiffViewer` exposes only `annotationsFor` / `headerExtraFor`, no per-file `open`, so a parent cannot drive expand/collapse of its cards; Smart Diff's ⇕ therefore renders `FileCard` (controlled `open`/`onOpenChange`) itself and deep-imports `AUTO_EXPAND_MAX_LINES` and `parsePatch`.
**Rule:** ALWAYS render `FileCard` directly (or add an `openFor` slot to `DiffViewer`) when a parent must control file open state — because `DiffViewer` keeps open state inside each card.
**Evidence:** `client/src/components/diff-viewer/DiffViewer/DiffViewer.tsx` → `DiffViewer` props | `DiffTab/_components/DiffGroup/DiffGroup.tsx` → imports of `FileCard`, `AUTO_EXPAND_MAX_LINES`

### 2026-12-02 — A view toggle must show the order actually rendered, not the stored preference
**Insight:** On a smart-diff SHA mismatch `DiffTab` rendered Original order but `OrderToggle` received `ui.order` ("smart") and the eyebrow stayed "Reviewer-ordered diff"; unit tests only checked the content, so only browser acceptance caught it. The same pass found `"{count} files"` strings rendering "1 files" because they skipped ICU plural.
**Rule:** ALWAYS derive a toggle's pressed state and its heading from the effective mode (`shownOrder = smartUnavailable ? "original" : ui.order`), disable the unavailable option, and assert `aria-pressed` / `disabled` in the fallback test; write every count string as `{count, plural, one {# x} other {# xs}}` — because a toggle that disagrees with the content reads as a broken feature.
**Evidence:** `DiffTab/DiffTab.tsx` → `shownOrder`, `OrderToggle` `smartDisabled`; `DiffTab.test.tsx` "on a revision mismatch the toggle and eyebrow show Original order…"; `messages/en/prReview.json` `smartDiff.filesCount|stats|openFindingsCount`

### 2026-12-02 — Refresh after a run in ONE place: the PrDetailView running → idle effect
**Insight:** `RunStatus` (Findings tab only) fires `onRunDone` from SSE, and the AD8 effect in `PrDetailView` fires on `activeRuns` → empty; when both refetched reviews / history / intent, every run on the Findings tab cost double requests, and Overview never refreshed intent. `RunStatus` only mounts for ids from `usePrActiveRuns`, so the effect is guaranteed to follow `onRunDone`.
**Rule:** ALWAYS put post-run refreshes in the `PrDetailView` effect and keep `onRunDone` to `invalidateActiveRuns` only — because that effect runs on every tab, while a second refresh path duplicates requests.
**Evidence:** `PrDetailView.tsx` → AD8 effect; test "FindingsTab's onRunDone only flips active runs; the effect does the single refresh"

### 2026-12-05 — Blast Radius links pin to index_sha, and a degraded index is never "no callers"
**Insight:** Callers and their lines come from the repo-intel INDEX snapshot (default branch at `last_indexed_sha`), not the PR head, so `githubBlobUrl(repo, pr.head_sha, …)` would point at wrong lines; `index_sha` may also be null (empty `last_indexed_sha`), then no link can be built.
**Rule:** ALWAYS build caller links with `blast.index_sha` (no sha → plain text) and resolve the card state via `resolveBlastState()` where `degraded:true` always wins over "no callers" — because the sha identifies the tree the lines belong to and an incomplete index proves nothing.
**Evidence:** `BlastRadiusCard/helpers.ts` → `callerHref()`, `resolveBlastState()` | test `BlastRadiusCard.test.tsx` "degraded … never 'no callers'"

## Tool & Library Notes

### 2026-11-22 — @testing-library/user-event is not installed in client
**Insight:** `client/package.json` has `@testing-library/react` and `jest-dom` only; importing `user-event` fails.
**Rule:** ALWAYS use `fireEvent` from `@testing-library/react` for clicks in client tests — because adding a dev dependency for it is out of scope for feature work.
**Evidence:** `FindingsPanel/FindingsPanel.test.tsx` → `toggleHideLow()`, `chip()`

### 2026-11-22 — pnpm 12 refuses client scripts with ERR_PNPM_VERIFY_DEPS_BEFORE_RUN
**Insight:** pnpm ≥11 no longer reads the `pnpm.overrides` field of `client/package.json`, so its pre-run deps check fails and `pnpm test` / `pnpm typecheck` / `pnpm dev` exit before running; a piped `| tail` hides the non-zero exit.
**Rule:** ALWAYS use pnpm 10 (`npm i -g pnpm@10`), or set `pnpm_config_verify_deps_before_run=false` for a one-off run, and NEVER run `pnpm install` under pnpm 12 here — because it would drop the overrides from the lockfile.
**Evidence:** `client/package.json` → `pnpm.overrides`; command `pnpm_config_verify_deps_before_run=false pnpm typecheck`

### 2026-11-25 — eslint-disable comments in client suppress nothing
**Insight:** No package has an ESLint config or `lint` script, so `// eslint-disable-line react-hooks/exhaustive-deps` in `ConfigTab.tsx` and `ReviewRunAccordion.tsx` is decorative and hook-rule violations go unchecked.
**Rule:** NEVER treat an eslint-disable comment as proof a rule was considered — because no linter runs; verify hook deps by hand until P0-1 in `docs/improvement-plan.md` lands.
**Evidence:** `client/package.json` (no lint script) | `ConfigTab.tsx` → reset `useEffect`
> **Superseded 2026-11-25:** ESLint now runs (`client/eslint.config.mjs`, `pnpm lint`, `client.yml`); disable comments are live again and an unused one is reported.

### 2026-11-25 — no-restricted-imports group negation ignores ../ paths
**Insight:** In `no-restricted-imports`, a `group` like `["../../../*", "!**/messages/**"]` still flags `../../../../messages/en/x.json`, because the gitignore-style matcher doesn't apply `**` negations to paths starting with `../`.
**Rule:** ALWAYS express "deep relative except X" with the `regex` option (`^(?:\.\./){3,}(?!\.\./)(?!messages/)`) — because `group` negation silently keeps the false positives.
**Evidence:** `client/eslint.config.mjs` → `no-restricted-imports` pattern | `pnpm lint` (0 `messages/` hits after the switch)

### 2026-11-25 — Next 15 lints during next build once ESLint is installed
**Insight:** Adding `eslint` + `eslint-config-next` makes `next build` run ESLint and fail on lint errors, which silently couples the production build (and e2e, which builds the web app) to lint.
**Rule:** ALWAYS keep `eslint: { ignoreDuringBuilds: true }` in `next.config.mjs` and run `pnpm lint` as its own CI step — because a new lint error must not break the build or the e2e stack.
**Evidence:** `client/next.config.mjs` → `eslint.ignoreDuringBuilds` | `.github/workflows/client.yml` → `pnpm lint`

### 2026-11-26 — vendor/ui Markdown drops raw HTML instead of escaping it
**Insight:** `<Markdown>` from `@devdigest/ui` removes raw HTML blocks entirely (`<script>…</script>` disappears), so a "shown as text" acceptance check is not literally met — it is safe, but invisible.
**Rule:** ALWAYS phrase XSS acceptance checks as "no element created" for `<Markdown>` — because escaping-as-text would need a change to the shared component.
**Evidence:** `client/src/app/skills/_components/SkillDetail/_components/PreviewTab/PreviewTab.test.tsx`
> **Update 2026-12-08:** Only block-level HTML disappears; inline raw HTML (e.g. `<script>x</script>` in a paragraph) renders as literal text. F002's Project Context page therefore strips tags first with `stripRawHtml` (`ProjectContextView/helpers.ts`), which also removes `<div>`-like text inside code fences; fixing it once inside the shared Markdown would be cleaner.

### 2026-11-26 — vendor/ui Modal closes only through onClose (backdrop + X), never on Esc
**Insight:** `Modal` in `@devdigest/ui` wires `onClose` to the backdrop click AND renders the X only when `onClose` is set; it has no Escape handler. Omitting `onClose` therefore makes a dialog closable only by its own footer buttons.
**Rule:** ALWAYS omit `onClose` for a dialog whose state would be lost on close (e.g. MergeConflictsDialog, conflicts live only in the client cache) — because a stray backdrop click otherwise discards it with no confirmation.
**Evidence:** `client/src/vendor/ui/kit/Modal.tsx` → `Modal` | test `MergeConflictsDialog.test.tsx` "has no X / backdrop close"

### 2026-11-27 — jsdom has no Blob.text(): read files with FileReader
**Insight:** `File.text()` works in browsers but is missing in the client's jsdom, so `await file.text()` throws in tests and an import helper silently returns its "readFailed" branch.
**Rule:** ALWAYS read a picked / dropped file through `FileReader.readAsText` — because it works in browsers and in jsdom, so the same code path is tested.
**Evidence:** `client/src/app/skills/_components/CreateSkillModal/helpers.ts` → `readAsText()`, `readSkillFile()` | test `helpers.test.ts` "readSkillFile reads a Markdown file"

### 2026-12-01 — PR bodies mix markdown with raw HTML; `<Markdown>` shows the tags literally
**Insight:** Dependabot bodies use `<details>/<h2>/<li>/<code>`; react-markdown without rehype-raw prints them as text, and the old `pre-wrap` div printed everything raw.
**Rule:** ALWAYS run a PR body through `descriptionToMarkdown` (linear regexes, no raw HTML kept) and render it with the shared `<Markdown>` — because enabling raw HTML would open an XSS path from untrusted PR text.
**Evidence:** `OverviewTab/helpers.ts` + `helpers.test.ts` (incl. a linear-time test on unclosed tags)

### 2026-12-02 — SeverityBadge compact drops the severity word
**Insight:** `<SeverityBadge compact />` renders the icon only; `FindingCard` uses it compact, so a row badge that must read "⚠ warning" needs the non-compact variant.
**Rule:** ALWAYS use the non-compact `SeverityBadge` where the severity word must be visible (diff row badges) — because compact is icon-only and tests asserting the word fail.
**Evidence:** `FindingCard/FindingCard.tsx` → `<SeverityBadge … compact />` | test `DiffTab.test.tsx` severity-word assertion

### 2026-12-09 — jsdom drops `!important` from `style.setProperty`; test via the style attribute
**Insight:** `el.style.setProperty('stroke', v, 'important')` is lost when jsdom serialises the style attribute, so a test reading `getAttribute('style')` for `!important` fails; Mermaid's injected CSS also needs `!important` to lose to an inline stroke.
**Rule:** ALWAYS set an inline `!important` through `setAttribute('style', …)` when a test asserts it, and verify real Mermaid node ids (`flowchart-n<i>-…`) by hand on a rendered page — because jsdom cannot prove either.
**Evidence:** `client/src/components/mermaid-diagram/helpers.ts` → `applyNodeStroke`; `ArchitectureSection.components.test.tsx` "AC-24"

### 2026-12-09 — TanStack Query results reach React via a real setTimeout(0)
**Insight:** In hook tests with `vi.useFakeTimers()`, after `advanceTimersByTimeAsync(pollMs)` the refetch has fired (request count is right) but `result.current.data` is still the old value: notifyManager delivers to React through a real `setTimeout(0)` that fake timers don't flush; an extra `advanceTimersByTimeAsync(0)` does not help either.
**Rule:** ALWAYS assert polled data with `await vi.waitFor(() => expect(...))` and keep request-count assertions synchronous — because the count proves the interval, waitFor absorbs the delivery tick.
**Evidence:** `client/src/lib/hooks/brief.test.ts` "AC-48 polls GET every 2 s…"

## Recurring Errors & Fixes

### 2026-11-22 — "borderColor … conflicting borderLeftColor" warning in FindingsPanel tests is pre-existing
**Insight:** React warns "Updating a style property during rerender (borderColor) when a conflicting property is set (borderLeftColor)" whenever a card's `focused` flips; the cause is `FindingCard/styles.ts` mixing `borderColor` with `borderLeftColor`, not the panel or its filters.
**Rule:** NEVER chase this warning in FindingsPanel changes — because it comes from FindingCard, which the severity-filter spec leaves untouched; fix it only in a FindingCard task (split `borderColor` into per-side colors).
**Evidence:** `FindingCard/styles.ts` → card style (`borderColor`, `borderLeftColor`); test `FindingsPanel severity counters` stderr

### 2026-11-25 — "Super expression must either be null or a function" on every route in next dev
**Insight:** Importing the `@devdigest/ui` barrel from a Server Component (here the root `not-found` view) pulls its client-only class components into the RSC graph; `next dev` then 500s on every page, while `next build` + `next start` still pass, so only e2e catches it.
**Rule:** ALWAYS keep any component that imports `@devdigest/ui` a `"use client"` file (server `page.tsx`/`not-found.tsx` render it) and run `e2e:hermetic` after making a component server-only — because the production build does not reproduce the dev-mode crash.
**Evidence:** `src/app/_components/NotFoundView/NotFoundView.tsx` → `"use client"` | `./scripts/e2e.sh` ("web never became reachable" + the TypeError in the web log)

### 2026-11-26 — Value import from @devdigest/shared breaks the Next build
**Insight:** `Module not found: Can't resolve './contracts/findings.js'` (page 500) when a component imports a runtime value (e.g. `SkillType.options`) from `@devdigest/shared`. The barrel re-exports with `.js` extensions, which Next's webpack does not map to `.ts`; `import type` works only because it is erased. Typecheck and vitest both pass, so only the dev server shows it.
**Rule:** ALWAYS import `@devdigest/shared` with `import type` in client code and keep enum value lists as local constants (`as const satisfies readonly X[]`) — because a value import compiles in tsc/vitest but crashes the page at runtime.
**Evidence:** `client/src/vendor/shared/index.ts` → `export * from './contracts/findings.js'`; fix in `client/src/app/skills/_components/constants.ts` → `SKILL_TYPES`

### 2026-11-26 — findByRole("status") returns the empty toast region
**Insight:** `ToastProvider` renders a `role="status"` live region, so in any test wrapped with it `findByRole("status")` matches the (empty) toast container instead of your own status banner.
**Rule:** ALWAYS find a status banner by its text and then `.closest("[role=status]")` — because the toast region is always mounted first.
**Evidence:** `client/src/lib/toast.tsx` → `role="status"` | test `ConventionsView.test.tsx` "a scan that keeps nothing keeps the header…"

### 2026-11-26 — Create-skill mocks without conflicts break the success path
**Insight:** Since stage 2, `useCreateSkillFromConventions` onSuccess reads `conflicts.length`; a mock body `{ skill }` (the stage-1 shape) throws inside onSuccess, so `router.push` is never called and the test fails on navigation, not on the data.
**Rule:** ALWAYS mock `ConventionSkillResult` in full: `{ skill, added, duplicates, conflicts: [] }` — because the contract fields are required and the hook trusts them.
**Evidence:** `CreateSkillFromConventionsModal.test.tsx` "prefills from the draft…" | `client/src/lib/hooks/conventions.ts` → `useCreateSkillFromConventions()`

## Session Notes

- 2026-11-21 — M1 run cost (client: RunCostBadge in PR list, timeline, trace drawer, verdict banner): done, 68 tests green; see "Keep shared src/components free of their own i18n namespace"

- 2026-11-22 — M1 severity counters & filter (client: FindingsPanel chips + filter, 21 panel/helper tests, 87 client tests green): done; see "Iterate severity levels from the contract, not from SEV"

- 2026-11-25 — Researched React/Next.js architecture practices and added `.claude/skills/frontend-architecture` (SKILL, examples, references): done; see "Use the @/ alias in new imports despite existing ../../../ chains"

- 2026-11-26 — M2 Skills client (Skills page 4 tabs, Agent Skills tab, SKILLS LAB nav, list-detail shell, Dropdown `disabled` items): 198 tests green; see "Per-query retry overrides on hooks"

- 2026-11-26 — Conventions Extractor stage 1 client (/repos/:repoId/conventions page, card, edit + create modals, nav g c, formatRelative moved to lib/format): 233 tests green; see "A plain-object route in mockFetch cannot fail"

- 2026-11-26 — Conventions Extractor stage 2 client (target SearchableSelect + MergeForm, MergeConflictsDialog → ConfigTab form, single-PATCH edit): 247 tests green; see "Merge conflicts travel to the Config tab through a never-fetched query"

- 2026-11-26 — Conventions Extractor stage 3 client (AgentSuggestionsDialog after create / merge via ?suggest=1, after MergeConflictsDialog; useLinkAgentSkill; skill delete/rename invalidate conventions): 262 tests green; see "Invalidating the suggestions list after each link empties the open dialog"

- 2026-11-27 — Skills safety UI + import tabs (card delete, rejected conventions hidden, SkillSafety banner/yellow highlight/Save gating, Add skill dialog Create · From file · Import from URL, agent suggestions act per row): client 299 green; see "jsdom has no Blob.text(): read files with FileReader"

- 2026-12-02 — Smart Diff Stage 1 client (19 diff-viewer characterization tests green on unchanged code, AD6 wordless slots + 6 tests): client 331 tests green; see "Wrap diff-viewer tests via render's wrapper option"

- 2026-12-02 — Smart Diff Stage 2 client (S3: smart/original order, 5 groups, counters from usePrReviews, inline FindingCard, shared toggle, SHA gate; 342 unit tests green): done; see "Group-level expand-all needs FileCard, not DiffViewer"

## Open Questions

- 2026-11-25 — Is the hard-coded hex `MODEL_COLOR` map an accepted exception to "no hard-coded colors / CSS variables only"? (context: `src/app/agents/_components/AgentCard/constants.ts` → `MODEL_COLOR`)

- 2026-11-25 — Will the client ever be deployed publicly? It decides SEO scope: today only root `metadata` exists, there is no `robots.ts`/`sitemap.ts`, and repo/PR/settings screens would need `noindex` (context: `src/app/layout.tsx` → `metadata`; `.claude/skills/frontend-architecture/SKILL.md` §12–13)
