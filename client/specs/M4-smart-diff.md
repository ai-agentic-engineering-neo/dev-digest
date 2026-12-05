# M4 — Smart Diff (client)

Status: approved 2026-12-01, branch `feat/m4-smart-diff` ·
API/contract counterpart and requirements R1–R7, decisions D1–D7 and Rule L:
[server/specs/M4-smart-diff.md](../../server/specs/M4-smart-diff.md) (steps S1–S4)

## Goal
On the PR "Files changed" tab, group files by role (core → tests → wiring → docs → boilerplate) and show the agent's
findings inside the diff: "● K" on group headers, a dot on file cards, and a finding card under the line.

## Constraints
- `@devdigest/shared` is type-only in client code (client/INSIGHTS.md); role order and severity → label maps are local
  `Record<…>` objects typed against the contract.
- Tests mock hooks by alias: `vi.mock("@/lib/hooks/…")`.
- UI comes from `@devdigest/ui` only. It has no segmented control → the order toggle is two `Button`s with
  `active` / `aria-pressed`.
- All strings in `messages/`.

## Steps
**S5 Promote FindingCard** [frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library]
- Files: move `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingCard/*` to
  `client/src/components/findings/FindingCard/`; modify `.../_components/FindingsPanel/FindingsPanel.tsx`.
- Change: alias imports (`@/lib/github-urls` instead of the deep relative path), fix the test's messages import,
  FindingsPanel imports `@/components/findings/FindingCard`. No behaviour change.
- Acceptance: no imports from the old path; FindingCard and FindingsPanel tests green.
- Verify: client `pnpm typecheck && pnpm exec vitest run src/components/findings "src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel"`.

**S6 useSmartDiff hook + invalidation** [frontend-ui-architecture, react-best-practices, next-best-practices for page.tsx]
- Files: create `client/src/lib/hooks/smart-diff.ts`; modify `client/src/app/repos/[repoId]/pulls/[number]/page.tsx`.
- Change: `smartDiffKeys = { all: ["smart-diff"], pr: (id) => [...all, "pr", id] }`;
  `useSmartDiff(prId)` → `api.get<SmartDiffResponse>(\`/pulls/${prId}/smart-diff\`)`, `enabled: !!prId`.
  `onRunDone` invalidates `smartDiffKeys.pr(prId)` next to the intent invalidation.
- Acceptance: typecheck; `onRunDone` invalidates the key.

**S7 Findings inside the diff viewer (R4, R5)** [frontend-ui-architecture, react-best-practices, react-testing-library]
- Files: create `client/src/components/diff-viewer/findings.ts` + `findings.test.ts`,
  `UnmappedFindings/{UnmappedFindings.tsx,index.ts}`, `FileCard/FileCard.test.tsx`; modify `constants.ts`,
  `CodeLine/CodeLine.tsx`, `FileCard/FileCard.tsx`, `DiffViewer/DiffViewer.tsx`, `index.ts`, `styles.ts`,
  `client/messages/en/shell.json` (`diffViewer.findingLabel.{blocker,warning,suggestion}`, `diffViewer.hasFindings`,
  `diffViewer.unmappedTitle`).
- Change:
  - `findings.ts`: `DiffFindingApi { findings: FindingRecord[]; onAction(f, action); isPending(id); repoFullName?; headSha? }`;
    `findingKey(f) = "RIGHT:" + start_line`; `partitionFindings(fileFindings, renderedKeys) → { matched: Map, unmapped }`
    (mirrors `partitionThreads`); `mostSevere(findings)` (order from `SEVERITY_LEVELS` in `@/lib/severity`);
    `pathsWithFindings(findings): Set<string>` — **non-dismissed only** (Rule L).
  - `constants.ts`: `SEVERITY_LINE_LABEL: Record<Severity, "blocker" | "warning" | "suggestion">` (type-only import).
  - `DiffViewer` takes optional `findings?: DiffFindingApi` and passes it to `FileCard`.
  - `FileCard` filters by exact `file.path`; shows a dot next to the path (colour `SEV[mostSevere].c` of the
    non-dismissed findings, `aria-label`) only when the file has ≥1 non-dismissed finding, separately from the
    `MessageSquare` comment counter; renders `UnmappedFindings` (findings whose line is not in the diff) at the top
    of the body.
  - `CodeLine` takes `findings?: FindingRecord[]`: left stripe (`SEV[…].c`), right label (translated
    `SEVERITY_LINE_LABEL`), `FindingCard defaultExpanded` under the line for every finding of that line, dismissed
    ones muted as on Agent runs. Inline cards ignore `showComments`.
- Acceptance: unit tests for `partitionFindings`, `mostSevere`, `pathsWithFindings` (dismissed excluded). FileCard
  test: dot shown with a finding; dot and comment counter together; no dot when the only finding is dismissed;
  CRITICAL line shows "blocker" and the card (title, rationale, suggested fix) under it; Accept calls
  `onAction(f, "accept")`; an off-diff `start_line` is shown at the top. `src/test/smoke.test.tsx` stays green.
- Verify: client `pnpm typecheck && pnpm exec vitest run src/components/diff-viewer src/test`.

**S8 Smart order in DiffTab (R1–R3, R6, D6, D7)** [frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library]
- Files: create `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/{constants.ts,helpers.ts,helpers.test.ts,DiffTab.test.tsx}`,
  `DiffTab/_components/RoleGroup/{RoleGroup.tsx,index.ts}`, `DiffTab/_components/OrderToggle/{OrderToggle.tsx,index.ts}`;
  modify `DiffTab/DiffTab.tsx`, `page.tsx` (pass `repoFullName`, `headSha={pr.head_sha}`),
  `client/messages/en/prReview.json`.
- Change:
  - `constants.ts`: `ROLE_META: Record<SmartDiffRole, { labelKey, descriptionKey, defaultOpen }>` in display order
    (docs, boilerplate `defaultOpen: false`); `ROLE_ORDER = Object.keys(ROLE_META) as SmartDiffRole[]`.
  - `helpers.ts`:
    - `selectDiffFindings(reviews)` — Rule L: `kind === "review"`, newest `created_at` first, latest review per
      `agent_id` (null agent counts alone); returns all their findings (cards), dismissed included.
    - `orderBySmartDiff(files: PrFile[], smart?: SmartDiffResponse)` → `{ role, files }[] | null`: `ROLE_ORDER`,
      `pr.files` index order inside a group, empty groups dropped; `null` when `smart` is missing or does not cover
      every `pr.files` path (→ Original order, D7).
    - `filesWithFindings(files, paths)` → K (files, not findings).
    - `diffTotals(files)` → additions / deletions sums.
  - `DiffTab` uses `usePrReviews`, `useSmartDiff`, `useFindingAction` (`mutate({ findingId, action, prId })`;
    `isPending` matches `variables.findingId`) and builds `DiffFindingApi` next to `commenting`. Header:
    `SectionLabel` `smartDiff.header` ("Reviewer-ordered diff"), `smartDiff.summary`
    ("{files} files · +{additions} −{deletions}"), `OrderToggle`, and the comments button with text in
    `smartDiff.showComments` / `hideComments`. The hard-coded "Files changed · N files" is removed.
  - `RoleGroup` header: label, one-line description, "● K" (only K > 0, `aria-label` `smartDiff.filesWithFindings`),
    `smartDiff.filesCount`. Collapsible; collapsed children are not rendered; expanded `FileCard`s keep the
    `AUTO_EXPAND_MAX_LINES` rule.
  - Original order (and fallback) renders one `DiffViewer` with `pr.files`; dots and cards still shown.
  - New `prReview.smartDiff` keys: `testsLabel`, `docsLabel`, `{core,tests,wiring,docs,boilerplate}Description`,
    `header`, `summary`, `smartOrder`, `originalOrder`, `orderLabel`, `filesWithFindings`, `showComments`,
    `hideComments`. Descriptions: core "The substance of the change — review closely"; tests "Proves the change works
    — check what is covered"; wiring "Hooks the core into the app"; docs "Explains the change — read for context";
    boilerplate "Generated / mechanical — skim".
- Acceptance: `helpers.test.ts` — ordering, GitHub order inside a group, null fallback, K counts files not findings,
  Rule L (older run of the same agent ignored, null agent counted alone). `DiffTab.test.tsx`
  (`vi.mock("@/lib/hooks/reviews")`, `vi.mock("@/lib/hooks/smart-diff")`, intl `{ prReview, shell }`): headers in
  order core → tests → wiring → docs → boilerplate with description and "N files"; docs and boilerplate file paths
  hidden until clicked, core visible; "● 1" for two findings in one file; no counter at K = 0; dismissed-only file has
  no dot and does not count; toggle to Original order gives a flat GitHub order and the dot is still there;
  smart-diff `isError` / `isLoading` renders the flat diff.
- Verify: client `pnpm typecheck && pnpm exec vitest run "src/app/repos/[repoId]/pulls/[number]/_components/DiffTab" && pnpm test`,
  then open `/repos/:id/pulls/:n?tab=diff` under `pnpm dev` (runtime-import check, client/INSIGHTS.md).

## Test plan
`components/findings/FindingCard/FindingCard.test.tsx` (moved), `components/diff-viewer/findings.test.ts`,
`components/diff-viewer/FileCard/FileCard.test.tsx`, `DiffTab/helpers.test.ts`, `DiffTab/DiffTab.test.tsx`.
Commands: `pnpm typecheck`, `pnpm test` (no Docker).

## Out of scope
Changes to the Agent runs tab, URL-persisted toggle state (local `useState`; switching order remounts file cards),
e2e journey with seeded findings.

## Status / deviations
Implemented 2026-12-01.
- Added `DiffTab/styles.ts` and `DiffTab/_components/RoleGroup/styles.ts` (component styles live in `styles.ts`).
- `CodeLine` takes `findingApi?: DiffFindingApi` next to `findings` (cards need `onAction`, `isPending`, GitHub link
  data). Extra exports: `openFindings` (`findings.ts`) and `pathsWithFindings` (diff-viewer `index.ts`).
- A line whose findings are all dismissed gets no stripe or label; its muted cards still show (consistent with dots
  and the server's `finding_lines`).
- Tests use `fireEvent`: `@testing-library/user-event` is not installed.
- `selectDiffFindings` breaks `created_at` ties by review id descending, like the server.
- After pr-self-review: the flat fallback applies only when there is no smart-diff data (loading, or the first fetch
  failed); a failed refetch keeps the last data and the grouped view. The "● K" counter and the file card's comment
  counter are `role="img"` with an `aria-label` (`diffViewer.commentCount`), and tests query them by role.
- After user review of the demo: a "Show/Hide findings (N)" button next to the comments toggle
  (`smartDiff.showFindings` / `hideFindings`, N = finding cards of the selected reviews). It hides the inline and
  off-diff finding cards (`DiffFindingApi.showFindings`, default shown); dots, "● K", the line stripe and label stay.
  The comments toggle still controls GitHub comments only. "N files" uses ICU plural ("1 file").

## Risks
- Toggling order resets per-file open state (remount).
- If smart-diff covers only part of `pr.files` (concurrent `pr_files` rewrite), the tab shows Original order until
  the next refetch.
