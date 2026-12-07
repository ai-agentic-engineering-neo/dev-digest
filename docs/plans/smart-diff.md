# Smart Diff — File Grouping by Role + Inline Finding Comments

## Goal

Add a "Smart Diff" view to the Files changed tab that groups PR files by functional role (core / tests / wiring / docs / boilerplate) in a fixed order with role-labelled section headers, and renders each review finding as an inline comment card below the relevant diff line, so reviewers see feedback in context without switching to the Findings tab.

## Non-goals

- No LLM-generated `pseudocode_summary` per file (field exists in schema; leave `null`).
- No `split_suggestion.too_big` logic or proposed-splits UI (always return `too_big: false`, empty splits).
- No persistent toggle state (original-order vs grouped is session-only React state).
- No changes to the existing GitHub comment thread system in `CodeLine`.
- No new DB migration — the route reads from existing tables.
- No changes to `reviewer-core/`.

## Requirements

- REQ-1: `SmartDiffRole` enum in both `brief.ts` copies (server and client vendor) MUST include `tests` and `docs` in addition to the existing `core`, `wiring`, `boilerplate`.
- REQ-2: `classifyFile(path: string): SmartDiffRole` exists in `server/src/modules/reviews/smart-diff/classifier.ts`, applies rules in first-match order: boilerplate → tests → wiring → docs → core.
- REQ-3: `GET /pulls/:id/smart-diff` returns a valid `SmartDiffResponse` with files grouped by role (groups appear in order: core, tests, wiring, docs, boilerplate; empty groups are omitted), each file carrying `finding_lines` populated from the latest review's findings matching by `file` path and taking `start_line`.
- REQ-4: `usePrSmartDiff(prId)` React Query hook exists in `client/src/lib/hooks/reviews.ts`.
- REQ-5: `prReview.json` `smartDiff` section includes `testsLabel` and `docsLabel` keys.
- REQ-6: `DiffTab` renders a "Smart Diff" grouped view with role-section headers (role label + file count badge), controlled by a local `grouped` boolean toggle that defaults to `true`; toggling switches between grouped and original flat order.
- REQ-7: In grouped mode, files in the `docs` and `boilerplate` groups start collapsed by default regardless of line count; files in other groups follow the existing `AUTO_EXPAND_MAX_LINES` rule.
- REQ-8: Each role group header shows a dot + count of files within that group that have at least one finding line.
- REQ-9: Each `FileCard` header in Smart Diff mode shows a dot indicator (no number) when that file has findings — distinct from the existing GitHub-comment `<Icon.MessageSquare>` counter.
- REQ-10: `CodeLine` renders an inline `FindingInlineCard` below the code line when a finding's `start_line` equals the line's `newNo` (key `RIGHT:${start_line}`), with a coloured left stripe and severity label using `SEV` / `SeverityBadge` colour tokens.

## Contracts

Both copies of `brief.ts` must be updated to identical content for `SmartDiffRole`:

**`server/src/vendor/shared/contracts/brief.ts`** and **`client/src/vendor/shared/contracts/brief.ts`** — change:

```ts
// BEFORE
export const SmartDiffRole = z.enum(['core', 'wiring', 'boilerplate']);

// AFTER
export const SmartDiffRole = z.enum(['core', 'tests', 'wiring', 'docs', 'boilerplate']);
```

The client `brief.ts` also **completely lacks** `SmartDiff`, `SmartDiffFile`, `SmartDiffGroup`, `ProposedSplit`. The backend implementer must bring the client `brief.ts` to full parity with the server copy (adding all missing Smart Diff exports) while also updating `SmartDiffRole`.

The `SmartDiffResponse` alias in both `review-api.ts` files requires no change — it re-exports `SmartDiff` which is already declared.

## Backend steps

### B1 — Extend `SmartDiffRole` and sync client `brief.ts`

- **Requirement:** REQ-1
- **Depends on:** None
- **File(s):**
  - `server/src/vendor/shared/contracts/brief.ts`
  - `client/src/vendor/shared/contracts/brief.ts`
- **Change:** Add `'tests'` and `'docs'` to `SmartDiffRole` enum in the server copy. Rewrite the client copy to be identical to the server copy (it is currently an older stub that lacks all Smart Diff types). Both files must end up byte-for-byte equivalent in their Smart Diff section.
- **Skills:** `zod`
- **Tests:** `server/src/vendor/shared/contracts/brief.test.ts` — assert `SmartDiffRole.parse('tests')` and `SmartDiffRole.parse('docs')` succeed; assert `SmartDiffRole.safeParse('unknown').success === false`.
- **Acceptance:** Named tests pass AND `pnpm -C server typecheck` is clean AND `pnpm -C client typecheck` is clean.
- **Red-flag check:** Client `brief.ts` still missing `SmartDiff` export (would be caught by `pnpm -C client typecheck` failing on `review-api.ts` line `import { SmartDiff } from './brief.js'`).

### B2 — Implement `classifyFile` classifier

- **Requirement:** REQ-2
- **Depends on:** B1
- **File(s):** `server/src/modules/reviews/smart-diff/classifier.ts` (create)
- **Change:** Export `classifyFile(path: string): SmartDiffRole` using the five-rule ordered match: (1) boilerplate — `*.lock`, `pnpm-lock.yaml`, `package-lock.json`, `yarn.lock`, `dist/**`, `build/**`, `**/__snapshots__/**`, `*.snap`, `*.generated.*`, `*.min.js`; (2) tests — `**/*.test.ts`, `**/*.test.tsx`, `**/*.it.test.ts`, `**/*.spec.ts`, `**/test/**`, `**/tests/**`, `**/__tests__/**`, `e2e/**`; (3) wiring — `index.ts`, `index.js`, `*.config.*`, `tsconfig*.json`, `.eslintrc*`, `.env*`, `docker-compose*.yml`, `.github/**`, `.claude/**`; (4) docs — `**/*.md`, `docs/**`, `README*`, `CHANGELOG*`, `LICENSE`; (5) core — everything else. Use hand-written pattern matching (no new npm dependency). First-match wins.
- **Skills:** `typescript-expert`
- **Tests:** `server/src/modules/reviews/smart-diff/classifier.test.ts` — table-driven; must include at minimum:

  | path | expected |
  |------|----------|
  | `src/server.ts` | `core` |
  | `src/app.test.ts` | `tests` |
  | `src/app.it.test.ts` | `tests` |
  | `index.ts` | `wiring` |
  | `tsconfig.json` | `wiring` |
  | `README.md` | `docs` |
  | `docs/plan.md` | `docs` |
  | `pnpm-lock.yaml` | `boilerplate` |
  | `dist/bundle.js` | `boilerplate` |
  | `__tests__/__snapshots__/x.snap` | `boilerplate` |
  | `.claude/skills/security/SKILL.md` | `wiring` |
  | `e2e/README.md` | `tests` |

- **Acceptance:** All table-driven tests pass AND `pnpm -C server typecheck` is clean.
- **Red-flag check:** `e2e/README.md` classified as `docs` instead of `tests`.

### B3 — Implement `GET /pulls/:id/smart-diff` route

- **Requirement:** REQ-3
- **Depends on:** B1, B2
- **File(s):**
  - `server/src/modules/reviews/smart-diff/service.ts` (create)
  - `server/src/modules/reviews/routes.ts` (edit — add one route)
- **Change:** In `smart-diff/service.ts` implement `buildSmartDiff(prId, repo: ReviewRepository): Promise<SmartDiff>`. Steps: (1) load PR files via `repo.getPrFiles(prId)`; (2) load latest review via `repo.reviewsForPull(prId)` — take the first result (newest); (3) build a map `filePath → start_line[]` from `findings` of the latest review; (4) classify each file with `classifyFile`; (5) bucket files into the five roles; (6) emit groups only for non-empty buckets in fixed order `['core','tests','wiring','docs','boilerplate']`; (7) set `split_suggestion: { too_big: false, total_lines: sum(additions+deletions), proposed_splits: [] }`. In `routes.ts` add `GET /pulls/:id/smart-diff` using `IdParams` for params, `SmartDiffResponse` as the `200` response schema, and `ApiErrorBody` as the `404` response schema; call `service.getPull` to enforce workspace scope, then delegate to `buildSmartDiff`.
- **Skills:** `fastify-best-practices`, `response-schema`, `onion-architecture`
- **Tests:** `server/src/modules/reviews/smart-diff/service.test.ts` — hermetic unit tests with stub `ReviewRepository`; assert: empty findings → all `finding_lines: []`; findings matching by `file` path → correct `finding_lines`; group order is `core` before `tests` before `wiring` before `docs` before `boilerplate`; empty groups are absent from `groups`.
- **Acceptance:** Named tests pass AND `pnpm -C server typecheck` is clean AND route returns HTTP 200 with valid `SmartDiffResponse`.
- **Red-flag check:** Route handler returns raw DB rows or exposes `workspaceId`/`repoId` fields.

## UI steps

### U1 — Add i18n keys `testsLabel` and `docsLabel`

- **Requirement:** REQ-5
- **Depends on:** None
- **File(s):** `client/messages/en/prReview.json`
- **Change:** Inside `smartDiff` add `"testsLabel": "Tests"` and `"docsLabel": "Docs"` alongside the existing `coreLabel`, `wiringLabel`, `boilerplateLabel`.
- **Acceptance:** `pnpm -C client typecheck` is clean; U3 test passes.
- **Red-flag check:** Key added at top-level instead of nested inside `smartDiff`.

### U2 — Add `usePrSmartDiff` hook

- **Requirement:** REQ-4
- **Depends on:** B3
- **File(s):** `client/src/lib/hooks/reviews.ts`
- **Change:** Append `usePrSmartDiff(prId: string | null | undefined)` that calls `api.get<SmartDiffResponse>(`/pulls/${prId}/smart-diff`)` via TanStack Query with `queryKey: ['smart-diff', prId]` and `enabled: !!prId`. Import `SmartDiffResponse` from `@devdigest/shared`.
- **Acceptance:** `pnpm -C client typecheck` is clean.
- **Red-flag check:** Hook defines its own local DTO type instead of importing `SmartDiffResponse` from `@devdigest/shared`.

### U3 — Add `FindingInlineCard` component

- **Requirement:** REQ-10
- **Depends on:** B1, U1
- **File(s):**
  - `client/src/components/diff-viewer/FindingInlineCard/FindingInlineCard.tsx` (create)
  - `client/src/components/diff-viewer/FindingInlineCard/index.ts` (create)
- **Change:** Create `FindingInlineCard({ finding: FindingRecord })`. Renders: a 3px coloured left stripe, a `SeverityBadge` on the right, the finding `title`, and the finding `rationale`. Map severity to label: `CRITICAL → "blocker"`, `WARNING → "warning"`, `SUGGESTION → "suggestion"`. No accept/dismiss buttons. Use `SEV` colour tokens from `Badge.tsx`.
- **Acceptance:** Tests pass AND `pnpm -C client typecheck` is clean.

### U4 — Wire findings into `CodeLine`

- **Requirement:** REQ-10
- **Depends on:** U3
- **File(s):** `client/src/components/diff-viewer/CodeLine/CodeLine.tsx`
- **Change:** Add optional prop `findingsByLine?: Map<string, FindingRecord[]>` to `CodeLine`. After existing comment threads, render `FindingInlineCard` for findings where key `RIGHT:${ln.newNo}` matches. Import `FindingRecord` from `@devdigest/shared`.
- **Acceptance:** Tests pass AND `pnpm -C client typecheck` is clean.
- **Red-flag check:** Findings rendered on `del`-kind lines.

### U5 — Smart Diff grouping in `DiffTab`

- **Requirement:** REQ-6, REQ-7, REQ-8, REQ-9
- **Depends on:** U1, U2, U4, B3
- **File(s):** `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/DiffTab.tsx`
- **Change:** Consume `usePrSmartDiff(prId)`. Add `grouped` boolean state defaulting to `true`. Render toggle between "Smart Diff" and "Original order". When grouped: render groups in order `core → tests → wiring → docs → boilerplate`; each group has role label header, file count, and dot + count of files with findings (REQ-8). For each file render `FileCard` with `findingDot` and `findingsByLine`. Collapsed-by-default for `docs` and `boilerplate`. Fall back to flat list when not grouped or data unavailable.
- **Acceptance:** Tests pass AND `pnpm -C client typecheck` is clean.

### U6 — Wire `findings` prop into `FileCard`

- **Requirement:** REQ-9
- **Depends on:** U4, U5
- **File(s):** `client/src/components/diff-viewer/FileCard/FileCard.tsx`
- **Change:** Add optional props `findingDot?: boolean`, `findingsByLine?: Map<string, FindingRecord[]>`, `forceCollapsed?: boolean`. When `findingDot` is true, render a small filled dot next to the path (distinct from `<Icon.MessageSquare>`). When `forceCollapsed` is true, initialize `open` state to `false`. Pass `findingsByLine` to each `<CodeLine>`.
- **Acceptance:** Tests pass AND `pnpm -C client typecheck` is clean.

## Validation

Self-verify per step:
- Backend: `pnpm -C server typecheck` + `pnpm -C server test <path>`
- UI: `pnpm -C client typecheck` + `pnpm -C client test <path>`

Final verify:
- Backend: `pnpm -C server lint && pnpm -C server test`
- UI: `pnpm -C client lint && pnpm -C client test`

## Open questions

1. **`findings` prop threading in `DiffTab`.** If the page does not hold `findings` in scope, use `usePrReviews` locally but with same query key `['reviews', prId]` that `FindingsTab` already uses (TanStack Query will serve from cache).

2. **Classifier `.claude/**` pattern.** Hand-written matcher must correctly handle `**`-glob semantics; flag if too complex.

3. **Client `brief.ts` sync.** B1 rewrites the client `brief.ts`. Backend implementer must check for `\.intent\b` usages in `client/src` before writing and flag any consumer that would break.
