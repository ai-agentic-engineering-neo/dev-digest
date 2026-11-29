# Development Plan: M3 Smart Diff

- Specs: [server](../../server/specs/M3-smart-diff.md), [client](../../client/specs/M3-smart-diff.md)
- Packages: server, client (+ one e2e flow edit, no e2e spec)
- Status: approved 2026-11-29 (user: "подтверждаю, запускай implementer") — deadline tonight, so required steps are small and optional steps (P3) are last.
- Executed by: the `implementer` agent — S1–S2 first (the main session confirmed the TDD red run), then S3–S6 (server) and S7–S14, S17, S18 (client) as two parallel runs, then one run for the review fixes. S19 was skipped on its own condition.
- Outcome (2026-11-29): built; plan-verifier — no gaps left after the fixes; architecture-reviewer — CLEAN. Notes: [docs/homework-l03/README.md](../homework-l03/README.md).
- Main-session edits after the planner (2026-11-29): the DoD names the homework's three disputed cases correctly; S10 says the dotted message names are nested objects; S12 says a disabled smart-diff query is not "loading".
- Revision note: written once, with the coordinator's design-check amendments (1–10) applied before first save: extra classifier rows; no severity rank and no `prReview` text in the shared viewer (`DiffTab` passes translated strings); findings prop type in `diff-viewer/findings.ts`; own selector in `smart-diff/domain.ts`, no `pulls/index.ts`; empty groups mount no `DiffViewer`, group order from the response; `partitionByKey` in `diff-viewer/helpers.ts`; range-aware anchor rule; explicit `mockApi` answers; two new risks.

## Goal and definition of done

On the PR page's **Files changed** tab, files are grouped by role (core → tests →
wiring → docs → boilerplate) with a "Smart order / Original order" toggle, and
the findings of each agent's latest review are shown inside the diff (group
counter, file dot, bar + label on the line, `FindingCard` under it, end-of-file
block for unplaced findings). A new route `GET /pulls/:id/smart-diff` classifies
the PR's files with a pure `classifyFile(path)` and returns the `SmartDiff`
contract. No model call anywhere.

P1 (blocking)
- [ ] Five groups in the order core → tests → wiring → docs → boilerplate, each with its label and file count.
- [ ] A lock file is boilerplate; docs and boilerplate are collapsed on open (unless they hold a finding).
- [ ] After Run review the group header shows the count of files with findings.
- [ ] A file with findings shows the dot.
- [ ] In an expanded file the finding (severity, title, rationale) is under the right line.
- [ ] Original order restores GitHub's order.

P2
- [ ] Patterns and role order in one constants file; a table unit test including the three disputed cases (`__tests__/__snapshots__/x.snap`, `.claude/skills/security/SKILL.md`, `e2e/README.md`) and `e2e/package-lock.json`.
- [ ] The route response passes the `SmartDiff` contract; the enum is extended in both copies.
- [ ] No model call when viewing Smart Diff; grouping works before the first review.
- [ ] The finding line has the coloured bar and severity label.
- [ ] Accept / Dismiss work and change the finding's state.
- [ ] A finding outside the patch is shown at the end of the file.
- [ ] Finding cards hide with the same toggle as GitHub comments.

P3
- [ ] The card collapses to one line (already true of `FindingCard`).
- [ ] All labels from `prReview.json` key `smartDiff`.
- [ ] (optional) Sticky group header · empty state instead of zero counters · counters update after Run review without a reload.

## Context found

- `SmartDiffRole = z.enum(['core','wiring','boilerplate'])` — `server/src/vendor/shared/contracts/brief.ts:81`; `SmartDiff`, `SmartDiffFile`, `SmartDiffGroup` follow it (lines 84–112). The two shared copies are identical today (`diff -r` clean).
- `SmartDiffResponse = SmartDiff` — `server/src/vendor/shared/contracts/review-api.ts:174`. Contract test case — `server/test/contracts.test.ts:109`.
- Zod validator/serializer compilers set globally — `server/src/app.ts:73-74`.
- Module template — `server/src/modules/intent/{routes,service,ports,index}.ts`; route plugin wires `container.intentService` at the top (`intent/routes.ts:15-18`).
- Registry — `server/src/modules/index.ts` (one import + one entry per module).
- Reads that fit without new SQL: `PullsRepository.getById(workspaceId, id)` — `server/src/modules/pulls/repository.ts:81`; `filesAndCommits(pullId)` (no ORDER BY) — `:162`; `container.pullStore` — `server/src/platform/container.ts:140`; `ReviewRepository.reviewsForPull(prId)` (newest first, all kinds, with findings) — `server/src/modules/reviews/repository.ts:45` → `repository/review.repo.ts:87`; `container.reviewRepo` — `container.ts:144`.
- Existing latest-per-agent rule: `pickLatestReviewPerAgent` — `server/src/modules/pulls/domain.ts:49` (its input is pre-filtered to `kind='review'` in SQL); client twin `latestFindingsPerAgent` — `client/src/app/repos/[repoId]/pulls/helpers.ts:15` (filters `kind === "review"`, sorts most severe first by `SEVERITY_ORDER`, `pulls/constants.ts:58`).
- `ReviewRecord` / `FindingRecord` — `server/src/vendor/shared/contracts/review-api.ts:15,23`; `Severity` = CRITICAL/WARNING/SUGGESTION — `contracts/findings.ts:11`; `PrFile` — `contracts/platform.ts:212`.
- Route-test template — `server/test/intent.it.test.ts:128-185` (`startPg`, `seed`, `buildApp({ config, db, overrides })`, `MockLLMProvider.calls`). Table-test style — `server/test/repos-url.test.ts`.
- Seed PR #482 files stored without `patch`; finding "Hardcoded Stripe secret key in commit" on `src/config.ts:12` — `server/src/db/seed.ts:148-232`.
- Grounding keeps a finding whose range intersects a hunk — `reviewer-core/src/grounding.ts:55` (`rangeIntersects`), so `start_line` may be outside the rendered lines.
- Client: `DiffTab` — `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/DiffTab.tsx` (hardcoded "Hide comments"/"Show comments", "Files changed · N files", `useState(false)`); rendered at `page.tsx:184-191`; page has `pr.head_sha` and `repoFullName`.
- Shared viewer `client/src/components/diff-viewer/`: `DiffViewer` → `FileCard` (top-level `threadsForLine`, an existing offender) → `CodeLine`; `comments.ts` (`DiffCommentApi`, `lineKey`, `keysForLine`, `partitionThreads`, `cs`; imports `type Line` from `helpers.ts`); `helpers.ts` (`parsePatch`); `constants.ts` (`AUTO_EXPAND_MAX_LINES`); `styles.ts` (`lineRowFor`, `chevronFor`); `index.ts` line 4 re-exports `type DiffCommentApi`. Consumers: `DiffTab`, `client/src/app/skills/_components/SkillDetail/_components/VersionDiffModal/VersionDiffModal.tsx`, `client/src/test/smoke.test.tsx` (only `shell` messages).
- `FindingCard` props `{ f, focused, defaultExpanded, onAction, pending, repoFullName, headSha }`; action wiring precedent — `_components/FindingsPanel/FindingsPanel.tsx:54-58,82-91`.
- Hooks: `usePrReviews`, `useFindingAction` (invalidates `reviews(prId)`) — `client/src/lib/hooks/reviews.ts:48,160`; keys only in `hooks/query-keys.ts`; barrel `hooks/index.ts`; one-file-per-domain precedent `hooks/intent.ts`.
- Messages: `client/messages/en/prReview.json:62-71` already has `smartDiff.{coreLabel,wiringLabel,boilerplateLabel,largeTitle,largeBody,filesCount,findingLines,groupedByRole}` — none is used in `src/` yet; `diffTab.*` at `:130`.
- Test helpers: `renderWithProviders`, `mockApi` (answers `{ ok: true }` for unhandled paths) — `client/src/test/render.tsx`.
- e2e flow — `e2e/specs/05-pr-diff.flow.json`.
- INSIGHTS that shape this plan:
  - `server/INSIGHTS.md` 2026-11-29: no unbounded regex over author-controlled text → the matcher uses `startsWith`/`endsWith`/`indexOf`.
  - `server/INSIGHTS.md` 2026-11-27: `buildApp` runs the stale-run reaper against the dev DB → new unit tests never call `buildApp`; only `*.it.test.ts` does, on its own Postgres.
  - `server/INSIGHTS.md` 2026-11-23 (Decisions): findings counted over each agent's latest `review`; "change both together" → now three places.
  - `server/INSIGHTS.md` Key Fact 2026-11-21 / `client/INSIGHTS.md` 2026-11-21: keep both contract copies identical in the same step.
  - `client/INSIGHTS.md` Key Fact 2026-11-22: a counter equals what is shown → all indicators derive from the reviews query.
  - `client/INSIGHTS.md` 2026-11-22: never `borderColor` next to `borderLeftColor` → inset `boxShadow` for the bar.
  - `client/INSIGHTS.md` 2026-11-28: `renderWithProviders` + `mockApi`, never `vi.mock` of hooks; ICU messages (no `<`/`>`); vitest filters by plain name fragment.
  - `client/INSIGHTS.md` 2026-11-21 / `e2e/INSIGHTS.md` 2026-11-21: `pnpm build` and `./scripts/e2e.sh` break the running dev server (shared `client/.next`).
  - `client/INSIGHTS.md` 2026-11-29: `renderWithProviders` provides only listed namespaces (`prReview` is listed).
- Docs vs code: `server/README.md` has no route table; it has a mermaid module map (`:70-94`) and per-feature sections ("PR intent (M3)", `:149`). The plan follows the file's style. `server/test/routes-smoke.test.ts` header says the reaper lives in `server.ts`; `server/INSIGHTS.md` 2026-11-27 says `buildApp` runs it — treat the INSIGHTS entry as true (do not add rows to `routes-smoke`).

## Affected packages and modules

| Package | Module / route / page | New or changed | Spec |
|---|---|---|---|
| server + client | `vendor/shared/contracts/brief.ts` `SmartDiffRole` | changed (both copies) | both |
| server | `src/modules/smart-diff/` (constants, domain, ports, service, routes, index) | new | server |
| server | `GET /pulls/:id/smart-diff` | new | server |
| server | `src/modules/index.ts`, `README.md` | changed | server |
| client | `src/lib/hooks/smart-diff.ts`, `query-keys.ts`, `hooks/index.ts` | new / changed | client |
| client | `src/components/diff-viewer/` (`findings.ts` new; `helpers.ts`, `comments.ts`, `styles.ts`, `index.ts`, `DiffViewer`, `FileCard`, `CodeLine` changed) | changed | client |
| client | `[number]/_components/DiffTab/` (+ `constants.ts`, `helpers.ts`, `styles.ts`, tests) | changed | client |
| client | `[number]/_components/SmartDiffGroup/`, `DiffOrderToggle/` | new | client |
| client | `[number]/page.tsx` (two props to `DiffTab`) | changed | client |
| client | `messages/en/prReview.json` `smartDiff.*` | changed | client |
| e2e | `specs/05-pr-diff.flow.json` (two waits) | changed | client (Tests) |

## Constraints applied

- New behaviour is a new module, other modules untouched — `server/AGENTS.md`, user decision 1 — `smart-diff/` reads pulls and reviews data through its own ports, wired at the top of `routes.ts` with `container.pullStore` and `container.reviewRepo`; nothing in `pulls/`, `reviews/`, `intent/` changes.
- **Selector settled: own function, no `pulls/index.ts`.** `domain-is-pure` (onion-architecture) forbids `domain.ts` from importing another module, even through `index.ts`; and `pickLatestReviewPerAgent` takes `ReviewRef` rows, not `ReviewRecord`. So `smart-diff/domain.ts` has `latestReviewPerAgent(reviews)` with a comment naming its two twins, and a `server/INSIGHTS.md` Decisions entry records the rule (S16).
- Service has only read ports (no LLM, GitHub, git) — onion-architecture "depend on the narrowest shape" — "no model call" holds by construction; the it-test asserts it.
- No `repository.ts` in the module — onion-architecture "do not over-build" / "a module reads another module's data through that module's port, wired in the container" — the existing repositories already satisfy the narrowed ports; no new SQL.
- Handler = `getContext` + one service call — fastify-best-practices / onion-architecture — `schema: { params: IdParams, response: { 200: SmartDiffResponse } }`, no `parse` in the handler.
- `classifyFile` needs no npm package and no regex — rings 0 allow only `zod`; `server/INSIGHTS.md` 2026-11-29 / security (ReDoS on author-controlled input) — split patterns on `*`, match with `startsWith`/`endsWith`/`indexOf`, linear time.
- `domain.ts` imports only `@devdigest/shared` types and `./constants.js` — onion ring 0.
- One Zod schema per contract, two identical copies — root `AGENTS.md` / zod — S1 edits both and runs `diff -r`.
- New unit tests do not call `buildApp` — `server/INSIGHTS.md` 2026-11-27.
- Client data flow `component → hook → api.ts` — `client/AGENTS.md` / frontend-architecture — `useSmartDiff` in `src/lib/hooks/smart-diff.ts`, key in `query-keys.ts`.
- Shared viewer stays generic — frontend-architecture (`src/components` never imports `src/app`) and amendments 2–3:
  - no severity rank in the viewer: the findings prop contract is "most severe first" (`latestFindingsPerAgent` already sorts so); the first finding on a line / in a file sets the colour;
  - no `prReview` namespace in the viewer: `DiffTab` passes translated strings (severity words, dot label, end-block title function). The viewer's existing `shell` strings are untouched, so `VersionDiffModal` and `smoke.test.tsx` keep working.
- **(a) Home of the findings prop type:** new `client/src/components/diff-viewer/findings.ts`, types only (imports `type ReactNode` from react, `type FindingRecord, type Severity` from `@devdigest/shared`), beside `comments.ts`; `index.ts` re-exports it as a type, like `DiffCommentApi` on line 4. `helpers-and-constants-stay-pure` matches only `helpers.ts`/`constants.ts`, so a react type import here is allowed.
- **(b)** `DiffTab` imports `latestFindingsPerAgent` from `../../../helpers` (the `pulls` route folder's `helpers.ts`, an ancestor route file, not a component folder) — precedent `SeverityFilter.tsx` imports `../../../constants`. Allowed by `client/.dependency-cruiser.cjs`.
- **(c)** Namespace: the viewer uses none for findings; all finding text comes in through the prop. Smoke test unchanged.
- Generic partition, no copy — amendment 7 — `partitionByKey(items, keyOf, renderedKeys)` in `diff-viewer/helpers.ts`; `partitionThreads` in `comments.ts` calls it. `lineKey` moves from `comments.ts` to `helpers.ts` (its only users are in `comments.ts`), so the anchor helper can build keys without a `helpers.ts → comments.ts` cycle. `keysForLine` stays in `comments.ts`.
- Render slot vs "render factories" rule (react-best-practices) — `renderCard: (f) => ReactNode` is a render prop passed from the owner, not a local camelCase factory; the slot returns `<FindingCard … />` (a real component), and the viewer wraps each call in an element with `key={f.id}`, so identity is preserved.
- Existing offender edited moves — frontend-architecture "when the file you are editing breaks these rules" — `FileCard`'s top-level `threadsForLine` becomes a generic `itemsForLine` in `comments.ts`; `DiffTab`'s inline styles and hardcoded strings on edited lines move to `styles.ts` / messages. Untouched offenders (e.g. `CodeLine`'s hardcoded "Add a comment on this line") stay and are named in the implementer's summary.
- Severity → message-key map lives in `DiffTab/constants.ts` (amendment 3); role → label-key map in `SmartDiffGroup/constants.ts`; group order is NOT a client constant — it comes from the response (amendment 6).
- Bar style: inset `boxShadow` (or four per-side longhands), never `borderColor` + `borderLeftColor` — `client/INSIGHTS.md` 2026-11-22.
- Colours from `SEV` tokens of `@devdigest/ui`; no `vendor/ui` change — `client/AGENTS.md`, `client/INSIGHTS.md` 2026-11-22 (local `<button aria-pressed>` toggle like `SeverityFilter`).
- Messages ICU, no `<`/`>` — `client/INSIGHTS.md` 2026-11-28. Reuse existing `smartDiff` keys first.
- Tests: `renderWithProviders` + `mockApi`, every request answered explicitly (amendment 9); helper cases in `helpers.test.ts` — react-testing-library, frontend-architecture.
- No step's Check runs `pnpm build` in `client/` or `./scripts/e2e.sh` — dev server on :3000 shares `client/.next`.
- No migration, no new dependency, no `.github/` change, no `vendor/ui` change, Intent Layer and Agent runs tab untouched.

## Steps

### S1. Extend `SmartDiffRole` in both contract copies
- Package / layer: server + client / contracts (ring 0)
- Files: `server/src/vendor/shared/contracts/brief.ts` (line 81), `client/src/vendor/shared/contracts/brief.ts` (same line), `server/test/contracts.test.ts` (case at :109)
- Do: `export const SmartDiffRole = z.enum(['core', 'tests', 'wiring', 'docs', 'boilerplate']);` in both files, byte-identical. In the `SmartDiff` contract test, add groups for all five roles (one file each is enough) and assert `SmartDiffRole.options` equals `['core','tests','wiring','docs','boilerplate']`; add one `expect(() => SmartDiffRole.parse('vendor')).toThrow()`.
- Skills: zod, typescript-expert
- Depends on: —
- Check: `cd server && pnpm exec vitest run contracts` · `diff -r server/src/vendor/shared client/src/vendor/shared` (from repo root, prints nothing) · `cd server && pnpm typecheck` · `cd reviewer-core && npm run typecheck`

### S2. Classifier table test (TDD red)
- Package / layer: server / test
- Files: `server/test/smart-diff-domain.test.ts` (new)
- Do: `import { classifyFile } from '../src/modules/smart-diff/domain.js';` and one `describe('classifyFile')` with `it.each([...])('%s → %s', (path, role) => expect(classifyFile(path)).toBe(role))` over exactly this table (comments may mark the disputed rows):
  - boilerplate: `pnpm-lock.yaml`, `server/pnpm-lock.yaml`, `e2e/package-lock.json` (lock beats `e2e/**`), `yarn.lock`, `Cargo.lock`, `dist/index.js`, `build/app.js`, `src/__snapshots__/Card.test.tsx.snap`, `__tests__/__snapshots__/x.snap` (mandatory), `src/api/schema.generated.ts`, `public/vendor/chart.min.js`
  - tests: `server/test/reviews.it.test.ts`, `client/src/components/x/Button.test.tsx`, `src/foo.spec.ts`, `server/test/helpers/pg.ts`, `tests/fixtures/data.json`, `src/__tests__/util.ts`, `e2e/specs/05-pr-diff.flow.json`, `e2e/README.md` (mandatory), `a.test.ts`, `test/a.ts` (root-level directory segment)
  - wiring: `server/src/modules/smart-diff/index.ts`, `src/index.js`, `client/next.config.mjs`, `server/vitest.config.ts`, `server/tsconfig.test.json`, `.eslintrc.cjs`, `server/.env.example`, `docker-compose.yml`, `.github/workflows/client.yml`, `.claude/skills/security/SKILL.md` (mandatory)
  - docs: `README.md`, `docs/architecture.md`, `docs/plans/diagram.png`, `CHANGELOG`, `LICENSE`, `server/specs/M3-smart-diff.md`
  - core: `server/src/modules/reviews/service.ts`, `client/src/app/page.tsx`, `server/package.json`, `src/config.ts` (`*.config.*` needs `.config.` in the basename), `src/latest.ts` (`test` inside a word), `src/latest/a.ts`, `src/test` (a FILE named `test` is a basename, not a directory segment), `src/build/pipeline.ts` and `src/docs/tooltip.ts` and `packages/x/dist/a.js` (`build/**`, `docs/**`, `dist/**` are root-anchored)
- Skills: typescript-expert, onion-architecture (domain unit test, no doubles)
- Depends on: S1
- Check: `cd server && pnpm exec vitest run smart-diff-domain` — **expected to FAIL** (TDD red): the module `src/modules/smart-diff/domain.ts` / `classifyFile` does not exist yet. Report the failure; do not create the module in this step.

### S3. Rule table and `classifyFile` (green)
- Package / layer: server / domain (ring 0)
- Files: `server/src/modules/smart-diff/constants.ts` (new), `server/src/modules/smart-diff/domain.ts` (new)
- Do:
  - `constants.ts`: `ROLE_RULES: readonly { role: SmartDiffRole; patterns: readonly string[] }[]` — boilerplate, tests, wiring, docs in check order with exactly the patterns of the server spec (Behaviour §5); `FALLBACK_ROLE: SmartDiffRole = 'core'`; `ROLE_DISPLAY_ORDER: readonly SmartDiffRole[] = ['core','tests','wiring','docs','boilerplate']`. JSDoc on each, including the pattern semantics.
  - `domain.ts`: `classifyFile(path: string): SmartDiffRole` — first rule with a matching pattern wins, else `FALLBACK_ROLE`. A private `matchesPattern(path, pattern)` with three shapes:
    1. starts with `**/` and ends with `/**` → `dir` = middle; match when `dir` equals one of `path.split('/').slice(0, -1)` (whole segments, never the last).
    2. ends with `/**` (no leading `**/`) → `path.startsWith(dir + '/')` (root-anchored).
    3. no `/` → glob on the basename (`path` after the last `/`): `parts = pattern.split('*')`; if one part, equality; else basename starts with `parts[0]`, ends with `parts.at(-1)`, `basename.length >= sum of part lengths`, and the middle parts are found left to right with `indexOf(part, cursor)` inside `[parts[0].length, basename.length - last.length]`. Linear, no regex, no backtracking.
  - Imports: `type SmartDiffRole` from `@devdigest/shared`, `./constants.js`. No clock, no I/O.
- Skills: onion-architecture, typescript-expert, security
- Depends on: S2
- Check: `cd server && pnpm exec vitest run smart-diff-domain` passes without editing the table · `pnpm typecheck`

### S4. Selector and builder
- Package / layer: server / domain (ring 0)
- Files: `server/src/modules/smart-diff/domain.ts`, `server/test/smart-diff-domain.test.ts` (new `describe` blocks; the S2 table untouched)
- Do:
  - `latestReviewPerAgent(reviews: ReviewRecord[]): ReviewRecord[]` — input newest-first (as `reviewsForPull` returns); keep `kind === 'review'` only; first review per key `agent_id ?? 'none'`. JSDoc: same rule as `pulls/domain.ts` `pickLatestReviewPerAgent` and client `latestFindingsPerAgent`; change all three together.
  - `buildSmartDiff(files: { path: string; additions: number; deletions: number }[], findings: { file: string; start_line: number }[]): SmartDiff` — classify each file; return all five groups in `ROLE_DISPLAY_ORDER` (empty included); files sorted by `path` (`localeCompare` is fine; plain `<` comparison is deterministic — pick one and test it); each file `{ path, additions, deletions, finding_lines }`, `finding_lines` = unique ascending `start_line` of findings whose `file === path` (findings for paths not in `files` are therefore dropped); `split_suggestion = { too_big: false, total_lines: Σ(additions + deletions), proposed_splits: [] }`. No `pseudocode_summary` key.
  - Tests: builder — five groups in order with empty ones, sort by path, `finding_lines` dedupe + ascending, unknown-file finding dropped, `total_lines`, empty file list → five empty groups and 0; selector — two agents + a re-run of one (only the newest of that agent kept), a `summary` review ignored, two `agent_id: null` reviews share one key, accepted/dismissed findings are not filtered (the selector returns whole reviews). Result of `buildSmartDiff` parses with `SmartDiff`.
- Skills: onion-architecture, typescript-expert
- Depends on: S3
- Check: `cd server && pnpm exec vitest run smart-diff-domain` · `pnpm typecheck`

### S5. Ports and service
- Package / layer: server / application (ring 1)
- Files: `server/src/modules/smart-diff/ports.ts` (new), `server/src/modules/smart-diff/service.ts` (new), `server/test/smart-diff-service.test.ts` (new)
- Do:
  - `ports.ts`: `SmartDiffPullSource { getById(workspaceId: string, id: string): Promise<{ id: string } | undefined>; filesAndCommits(pullId: string): Promise<Pick<PrDetail, 'files'>>; }` and `SmartDiffReviewSource { reviewsForPull(prId: string): Promise<ReviewRecord[]>; }` (types from `@devdigest/shared`). JSDoc: satisfied by `container.pullStore` / `container.reviewRepo`.
  - `service.ts`: `SmartDiffServiceDeps { pulls: SmartDiffPullSource; reviews: SmartDiffReviewSource }`; `class SmartDiffService { constructor(private deps: SmartDiffServiceDeps) {} async forPull(workspaceId, prId): Promise<SmartDiff> }` — `getById` → `throw new NotFoundError('Pull request not found')` (`platform/errors.ts`) when undefined; then `filesAndCommits(prId)` and `reviewsForPull(prId)` (may run in `Promise.all`); `latestReviewPerAgent(reviews).flatMap(r => r.findings)` → `buildSmartDiff(files, findings)`.
  - Test with hand-written in-memory fakes (no `buildApp`): unknown PR → rejects with `NotFoundError` and the review fake is not called; PR with files and no reviews → `finding_lines` all empty; two agents plus a re-run of one → lines from the newest review of each agent only (the re-run's old line absent).
- Skills: onion-architecture, typescript-expert
- Depends on: S4
- Check: `cd server && pnpm exec vitest run smart-diff-service` · `pnpm typecheck` · `pnpm deps:validate`

### S6. Route, module index, registry, README, integration test
- Package / layer: server / infrastructure + composition
- Files: `server/src/modules/smart-diff/routes.ts` (new), `server/src/modules/smart-diff/index.ts` (new), `server/src/modules/index.ts`, `server/README.md`, `server/test/smart-diff.it.test.ts` (new)
- Do:
  - `routes.ts`: default plugin `smartDiffRoutes`; at the top `const service = new SmartDiffService({ pulls: container.pullStore, reviews: container.reviewRepo });`; `app.get('/pulls/:id/smart-diff', { schema: { params: IdParams, response: { 200: SmartDiffResponse } } }, async (req) => { const { workspaceId } = await getContext(container, req); return service.forPull(workspaceId, req.params.id); })`. Header comment: no LLM, GitHub or git.
  - `index.ts`: JSDoc + `export { classifyFile } from './domain.js';` only (L08 imports it with no HTTP or DB).
  - `modules/index.ts`: `import smartDiff from './smart-diff/routes.js';` and entry `smartDiff`.
  - `server/README.md`: add `smartDiff["smart-diff<br/>/pulls/:id/smart-diff"]` to the "Review & runs" subgraph of the mermaid map; add a "## Smart Diff (M3)" section after "PR intent (M3)" in the same style: what the module does, one-row route table (`GET /pulls/:id/smart-diff` — five groups in display order, `finding_lines` from each agent's latest review, `split_suggestion` placeholder, no LLM/GitHub/git), errors (404 / 422), and the classifier rule summary pointing at `src/modules/smart-diff/constants.ts`.
  - `smart-diff.it.test.ts` (copy the `intent.it.test.ts` routes block): `startPg`, `seed`, `buildApp({ config, db, overrides: { github: new MockGitHubClient(), llm: { openrouter: llm, openai: llm, anthropic: llm } } })` with one `MockLLMProvider`; find PR #482's id. Cases: 200 → `SmartDiff.parse(res.json())` succeeds, `groups.map(g => g.role)` is the display order, `src/config.ts` is in `core` with `finding_lines` containing 12; random uuid → 404; `not-a-uuid` → 422; after all requests `expect(llm.calls).toHaveLength(0)` (the mock fails the test if any model was called).
- Skills: onion-architecture, fastify-best-practices, typescript-expert, zod
- Depends on: S5
- Check: `cd server && pnpm typecheck` · `pnpm deps:validate` · `pnpm exec vitest run smart-diff` (unit files) · `pnpm exec vitest run smart-diff.it` (needs Docker; if Docker is absent the suite is skipped — say so)

### S7. Client hook `useSmartDiff`
- Package / layer: client / lib hooks
- Files: `client/src/lib/hooks/smart-diff.ts` (new), `client/src/lib/hooks/query-keys.ts`, `client/src/lib/hooks/index.ts`
- Do: key `smartDiff: (prId: Id, headSha: Id) => ["smart-diff", prId, headSha] as const`; hook `useSmartDiff(prId, headSha)` → `useQuery({ queryKey: queryKeys.smartDiff(prId, headSha), queryFn: () => api.get<SmartDiff>(\`/pulls/${prId}/smart-diff\`), enabled: !!prId })`; header comment like `intent.ts` ("never triggers an LLM call"). Not invalidated by runs (roles do not depend on reviews; a new head changes the key). Barrel `export * from "./smart-diff";`.
- Skills: frontend-architecture, typescript-expert, react-best-practices
- Depends on: S1
- Check: `cd client && pnpm typecheck` · `pnpm deps:validate`

### S8. Diff-viewer pure helpers: `lineKey` move, `partitionByKey`, `findingAnchorKey`, `itemsForLine`
- Package / layer: client / shared component (pure files)
- Files: `client/src/components/diff-viewer/helpers.ts`, `comments.ts`, `helpers.test.ts`, `FileCard/FileCard.tsx` (only the `threadsForLine` → `itemsForLine` swap)
- Do:
  - Move `lineKey` from `comments.ts` to `helpers.ts` unchanged; `comments.ts` imports it from `./helpers` (no re-export left behind).
  - `helpers.ts`: `partitionByKey<T>(items: T[], keyOf: (item: T) => string | null, renderedKeys: Set<string>): { matched: Map<string, T[]>; unplaced: T[] }` — input order preserved inside each bucket. `findingAnchorKey(f: { start_line: number; end_line?: number | null }, renderedKeys: Set<string>): string | null` — `RIGHT:start_line` if rendered; else the first `RIGHT:n` rendered for `n` in `start_line+1 .. max(start_line, end_line)`; else null. (Iterate over the range only if it is small, or iterate the rendered RIGHT numbers — choose an implementation bounded by the rendered line count, not by `end_line`.)
  - `comments.ts`: `partitionThreads(threads, renderedKeys)` keeps its signature and returned shape `{ matched, outdated }` but delegates to `partitionByKey(threads, th => lineKey(th.side, th.line), renderedKeys)`. Add generic `itemsForLine<T>(ln: Line, matched: Map<string, T[]>): T[]` (body of `FileCard`'s `threadsForLine`, using `keysForLine`); delete `threadsForLine` from `FileCard.tsx` and call `itemsForLine` there.
  - `helpers.test.ts` cases: `partitionByKey` (matched vs unplaced, order kept, null key → unplaced); `findingAnchorKey` — start line rendered; start line not rendered but a later line in range rendered → that line; nothing in range → null; empty `renderedKeys` (patch `null`) → null.
- Skills: frontend-architecture, typescript-expert
- Depends on: —
- Check: `cd client && pnpm exec vitest run diff-viewer smoke` · `pnpm typecheck` · `pnpm deps:validate`

### S9. Diff-viewer findings rendering
- Package / layer: client / shared component
- Files: `client/src/components/diff-viewer/findings.ts` (new), `index.ts`, `styles.ts`, `DiffViewer/DiffViewer.tsx`, `FileCard/FileCard.tsx`, `CodeLine/CodeLine.tsx`; optional new sub-component folders `FindingMarker/`, `UnplacedFindings/` (each with `index.ts`) if `CodeLine`/`FileCard` would pass ~120 lines
- Do:
  - `findings.ts` (types only): 
    `export interface DiffFindingsApi { findings: FindingRecord[]; show: boolean; renderCard: (finding: FindingRecord) => ReactNode; labels: { severity: Record<Severity, string>; fileDot: string; unplacedTitle: (count: number) => string } }` with JSDoc: `findings` arrive most severe first and only for files of this diff; the first finding on a line / in a file sets the colour; `show` hides cards and the end-of-file block, never bars, labels or dots. `index.ts`: `export type { DiffFindingsApi } from "./findings";`.
  - `DiffViewer`: optional `findings?: DiffFindingsApi`, passed to each `FileCard`. No other change (existing callers pass nothing → identical output).
  - `FileCard`: `fileFindings = findings?.findings.filter(f => f.file === file.path) ?? []`; build `renderedKeys` once (already done for threads) and `partitionByKey(fileFindings, f => findingAnchorKey(f, renderedKeys), renderedKeys)`; header dot (`<span role="img" aria-label={labels.fileDot}>`, colour `SEV[fileFindings[0].severity].c`) when `fileFindings.length > 0`, separate from the comment counter; pass `itemsForLine(ln, matchedFindings)` and the api to `CodeLine`; after the lines (also after the `noDiffText` block for `patch: null`), when `findings.show && unplaced.length > 0`, a block titled `labels.unplacedTitle(unplaced.length)` with `renderCard(f)` per finding (`key={f.id}`, reuse `cs.outdatedWrap` / `cs.outdatedTitle` styles). `AUTO_EXPAND_MAX_LINES` rule unchanged.
  - `CodeLine`: new props `lineFindings?: FindingRecord[]` and `findings?: DiffFindingsApi`; when `lineFindings.length > 0`: row style merged with `findingBarFor(SEV[first.severity].c)`; right-side label with `<Icon[SEV[first.severity].icon]>` and `labels.severity[first.severity]`; under the row (before comment threads), when `findings.show`, one wrapper per finding `key={f.id}` containing `renderCard(f)`.
  - `styles.ts`: `findingBarFor(color): CSSProperties` → `{ boxShadow: \`inset 3px 0 0 ${color}\` }`; `findingLabel`, `findingDot`, `findingCards` style entries (CSS variables only).
- Skills: frontend-architecture, typescript-expert, react-best-practices
- Depends on: S8
- Check: `cd client && pnpm exec vitest run diff-viewer smoke` (smoke unchanged and green) · `pnpm typecheck` · `pnpm deps:validate` · `pnpm lint`

### S10. Strings
- Package / layer: client / messages
- Files: `client/messages/en/prReview.json`
- Do: under `smartDiff`, keep the existing keys; change `filesCount` to `"{count, plural, one {# file} other {# files}}"` (unused today). Add: `testsLabel` "Tests", `docsLabel` "Docs", `filesChangedTitle` "Files changed · {count, plural, one {# file} other {# files}}", `order.smart` "Smart order", `order.original` "Original order", `order.label` "File order", `loading` "Grouping files…", `groupToggle` "{role}: show or hide files", `filesWithFindings` "{count, plural, one {# file with findings} other {# files with findings}}", `fileDot` "This file has findings", `severity.blocker` "blocker", `severity.warning` "warning", `severity.suggestion` "suggestion", `unplacedTitle` "{count, plural, one {# finding outside the diff} other {# findings outside the diff}}", `visibility.showComments` / `hideComments` "Show comments ({count})" / "Hide comments ({count})", `visibility.showFindings` / `hideFindings` "Show findings ({count})" / "Hide findings ({count})", `visibility.showBoth` / `hideBoth` "Show comments and findings ({comments} · {findings})" / "Hide comments and findings ({comments} · {findings})". Optional-step keys (`noReviewYet`) are added by S17. No `<`/`>`. Dotted names above are nested objects (`"order": { "smart": … }`), as `panel.severity` already is — next-intl has no dotted keys.
- Skills: frontend-architecture
- Depends on: —
- Check: `cd client && node -e "JSON.parse(require('fs').readFileSync('messages/en/prReview.json','utf8'))"` · `pnpm exec vitest run smoke`

### S11. DiffTab constants, helpers and their tests
- Package / layer: client / route component (pure files)
- Files: `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/constants.ts` (new), `helpers.ts` (new), `helpers.test.ts` (new); `_components/SmartDiffGroup/constants.ts` (new)
- Do:
  - `DiffTab/constants.ts`: `SEVERITY_WORD_KEY: Record<Severity, string> = { CRITICAL: "blocker", WARNING: "warning", SUGGESTION: "suggestion" }` (keys under `smartDiff.severity`); `DEFAULT_OPEN_ROLES: readonly SmartDiffRole[] = ["core","tests","wiring"]`; `FALLBACK_ROLE: SmartDiffRole = "core"`.
  - `SmartDiffGroup/constants.ts`: `ROLE_LABEL_KEY: Record<SmartDiffRole, string>` → `coreLabel`, `testsLabel`, `wiringLabel`, `docsLabel`, `boilerplateLabel`.
  - `DiffTab/helpers.ts` (no react/next/tanstack/next-intl imports):
    - `findingsInFiles(previews: PreviewFinding[] | FindingRecord[], files: PrFile[]): FindingRecord[]` — keeps order, drops findings whose `file` is not a PR file (input: the `finding` of each `latestFindingsPerAgent` item);
    - `bucketByRole(files: PrFile[], smartDiff: SmartDiff): { role: SmartDiffRole; files: PrFile[] }[]` — group order = `smartDiff.groups` order; files in PR-detail order; role looked up from the response by path, missing → `FALLBACK_ROLE`; a group present in the response with no files stays (empty);
    - `filesWithFindingsCount(files: PrFile[], findings: FindingRecord[]): number`;
    - `firstSeverityIn(files: PrFile[], findings: FindingRecord[]): Severity | null` — severity of the first finding (input is most severe first) whose file is in `files`;
    - `isGroupOpenByDefault(role, hasFinding): boolean` — `DEFAULT_OPEN_ROLES.includes(role) || hasFinding`;
    - `visibilityToggle(commentCount, findingCount, shown): { key: string; values: Record<string, number> } | null` — null when both are 0; else `visibility.(show|hide)(Comments|Findings|Both)` with `{ count }` or `{ comments, findings }`;
    - `defaultShown(userChoice: boolean | null, findingCount: number): boolean` — `userChoice ?? findingCount > 0`.
  - `helpers.test.ts`: cases for every helper (bucketing keeps GitHub order inside a group, a file absent from the response goes to core, five groups with an empty one, order taken from the response; findings for unknown files dropped; toggle key for comments only / findings only / both / none; default shown true with findings, false without, user choice wins).
- Skills: frontend-architecture, typescript-expert
- Depends on: S1, S10
- Check: `cd client && pnpm exec vitest run DiffTab` · `pnpm typecheck` · `pnpm deps:validate`

### S12. DiffTab, SmartDiffGroup, DiffOrderToggle and page wiring
- Package / layer: client / route components + page
- Files: `_components/DiffTab/DiffTab.tsx`, `_components/DiffTab/styles.ts` (new), `_components/SmartDiffGroup/{SmartDiffGroup.tsx,styles.ts,index.ts}` (new), `_components/DiffOrderToggle/{DiffOrderToggle.tsx,styles.ts,index.ts}` (new), `[number]/page.tsx` (lines 184-191)
- Do:
  - `page.tsx`: pass `repoFullName={repoFullName}` and `headSha={pr.head_sha}` to `DiffTab`. Nothing else.
  - `DiffTab` props add `repoFullName?: string | null; headSha?: string | null`. It calls `usePrComments`, `useCreatePrComment`, `usePrReviews(prId)`, `useSmartDiff(prId, headSha)`, `useFindingAction()`. Derive during render: `findings = findingsInFiles(latestFindingsPerAgent(reviews ?? []).map(p => p.finding), files)` (import from `../../../helpers`). State: `order: "smart" | "original"` (default `"smart"`), `userShown: boolean | null` (null), `groupOpen: Partial<Record<SmartDiffRole, boolean>>` ({}). `shown = defaultShown(userShown, findings.length)`; `commenting.showComments = shown`; `onSubmit` sets `userShown(true)`. Build `findingsApi: DiffFindingsApi = { findings, show: shown, renderCard: (f) => <FindingCard f={f} defaultExpanded pending={action.isPending} repoFullName={repoFullName} headSha={headSha} onAction={(kind) => prId && action.mutate({ findingId: f.id, action: kind, prId })} />, labels: { severity: { CRITICAL: t(\`smartDiff.severity.${SEVERITY_WORD_KEY.CRITICAL}\`), … }, fileDot: t("smartDiff.fileDot"), unplacedTitle: (count) => t("smartDiff.unplacedTitle", { count }) } }`. Import `FindingCard` from `../FindingCard` (index).
  - Header: `SectionLabel` title `t("smartDiff.filesChangedTitle", { count: filesCount })`; right side keeps the comments loading/error states, then the visibility button when `visibilityToggle(...)` is non-null (label `t(\`smartDiff.${key}\`, values)`), then `DiffOrderToggle`. Inline styles on edited lines move to `DiffTab/styles.ts`.
  - Body: `order === "original"` or smart-diff error → `<DiffViewer files={files} commenting={commenting} findings={findingsApi} />` (order toggle `disabled` on error); smart-diff loading → `Skeleton` placeholder (use the query's `isLoading`, not `isPending`: with `prId` null the query is disabled and must fall through to the flat list, not sit on the placeholder); else `bucketByRole(files, smartDiff).map(g => …)`: for each group `DiffTab` computes `findingFiles = filesWithFindingsCount(g.files, findings)` and `topSeverity` (severity of the first finding whose file is in the group, or null) and renders `<SmartDiffGroup key={g.role} role={g.role} files={g.files} findingFiles={findingFiles} topSeverity={topSeverity} open={groupOpen[g.role] ?? isGroupOpenByDefault(g.role, findingFiles > 0)} onToggle={…} viewer={{ commenting, findings: findingsApi }} />`, wrapped in a container labelled `t("smartDiff.groupedByRole")`. (`topSeverity` comes from a `DiffTab/helpers.ts` helper `firstSeverityIn(files, findings)` with a test case — add it in S11 if missed.)
  - `SmartDiffGroup` (never imports `../DiffTab/helpers`; it gets numbers, not rules): header `<button aria-expanded>` (disabled when `files.length === 0`) with chevron (`chevronFor` pattern), `t(\`smartDiff.${ROLE_LABEL_KEY[role]}\`)`, on the right a dot with `findingFiles` (hidden at 0; colour `SEV[topSeverity].c`; accessible name `smartDiff.filesWithFindings`) and `t("smartDiff.filesCount", { count: files.length })`. Body only when `open && files.length > 0`: `<DiffViewer files={files} commenting={viewer.commenting} findings={viewer.findings} />` — never mount `DiffViewer` for an empty group.
  - `DiffOrderToggle`: two `<button aria-pressed>` "Smart order" / "Original order" in a `role="group"` with `aria-label` `smartDiff.order.label`; `disabled` prop; styles from `SeverityFilter/styles.ts` pattern, CSS variables only.
- Skills: frontend-architecture, typescript-expert, next-best-practices, react-best-practices
- Depends on: S7, S9, S10, S11
- Check: `cd client && pnpm typecheck` · `pnpm deps:validate` · `pnpm lint` · `pnpm exec vitest run DiffTab diff-viewer smoke page` · the six greps of frontend-architecture "Check before you finish" add no new line

### S13. DiffTab component tests
- Package / layer: client / test
- Files: `_components/DiffTab/DiffTab.test.tsx` (new)
- Do: `renderWithProviders(<DiffTab prId="p1" filesCount={…} files={…} canComment repoFullName="acme/api" headSha="h1" />)` with `mockApi` answering **explicitly** `GET /pulls/p1/comments` (`[]`), `GET /pulls/p1/reviews` (one `review` with a CRITICAL finding on `src/a.ts` line inside the patch, plus one accepted WARNING finding on another core file), `GET /pulls/p1/smart-diff` (roles: `src/a.ts` core, `src/a.test.ts` tests, `pnpm-lock.yaml` boilerplate, `README.md` docs), `POST /findings/f1/accept` (`{ finding }`). Files given in a GitHub order that differs from the grouped order. Tests:
  1. happy path: five group headers in order Core, Tests, Wiring, Docs, Boilerplate with file counts; Boilerplate and Docs collapsed (`pnpm-lock.yaml` not in the document); core header shows "2" files with findings (the accepted finding counts); finding title and the word "blocker" render; the card is under its line.
  2. Original order: click "Original order" → file paths appear in the given GitHub order; no extra request recorded.
  3. Accept: click the card's Accept → `calls` contains `POST /findings/f1/accept`.
  4. Hide toggle: click "Hide comments and findings…" / "Hide findings (2)" → card title gone, file dot still present (by its accessible label).
  5. Edge: `/pulls/p1/smart-diff` answers `new ApiErrorReply(500, …)` → flat list renders all files, "Smart order" button disabled.
- Skills: react-testing-library, frontend-architecture, typescript-expert
- Depends on: S12
- Check: `cd client && pnpm exec vitest run DiffTab`

### S14. e2e flow waits
- Package / layer: e2e
- Files: `e2e/specs/05-pr-diff.flow.json`
- Do: after the `src/config.ts` wait add `{ "cmd": ["wait", "--text", "Smart order"], "label": "the Smart Diff order toggle renders" }` and `{ "cmd": ["wait", "--text", "Hardcoded Stripe secret key in commit"], "label": "the seeded finding shows in src/config.ts's end-of-file block (stored file has no patch)" }`; update `description`. No e2e spec file (assertions on an existing flow, not a new journey; precedent M1 flows 02/04; e2e spec index is empty).
- Skills: —
- Depends on: S12
- Check: `node -e "JSON.parse(require('fs').readFileSync('e2e/specs/05-pr-diff.flow.json','utf8'))"` (from repo root). The flow itself is not run locally (see Verification).

### S15. Whole-change verification pass
- Package / layer: all
- Files: —
- Do: run the Verification block below (minus the not-run-locally items); fix what fails inside the step that introduced it.
- Skills: onion-architecture, frontend-architecture
- Depends on: S1–S14
- Check: the commands in "Verification (whole change)".

### S16. INSIGHTS entries
- Package / layer: server, client docs
- Files: `server/INSIGHTS.md` (Decisions + Session Notes), `client/INSIGHTS.md` (Session Notes)
- Do: through the `engineering-insights` skill, append to `server/INSIGHTS.md` Decisions: "2026-11-29 — M3 Smart Diff counts each agent's latest `review`-kind review (no launch entity: one Run review = N `agent_runs` + N `reviews`; `multi_agent_runs` never written). The rule now lives in three places — `pulls/domain.ts` `pickLatestReviewPerAgent`, `smart-diff/domain.ts` `latestReviewPerAgent` (own copy: `domain-is-pure` forbids importing another module), client `latestFindingsPerAgent`; change them together. Evidence: server/src/modules/smart-diff/domain.ts". Add one Session Note per package. Any non-obvious lesson met during the work goes in too.
- Skills: —
- Depends on: S15
- Check: `git diff --stat server/INSIGHTS.md client/INSIGHTS.md` shows appended lines only.

### S17. (optional, P3) "No review has been run yet" hint
- Package / layer: client / route component
- Files: `DiffTab/helpers.ts` (+ test), `DiffTab/DiffTab.tsx`, `messages/en/prReview.json` (`smartDiff.noReviewYet` "No review has been run yet — run one to see findings in the diff.")
- Do: `hasAnyReview(reviews)` (any `kind === "review"`); when reviews are loaded and false, show the hint under the header instead of counters (counters are already hidden at 0).
- Skills: frontend-architecture, react-best-practices, typescript-expert
- Depends on: S13
- Check: `cd client && pnpm exec vitest run DiffTab` · `pnpm typecheck`

### S18. (optional, P3) Refresh reviews at page level when active runs empty
- Package / layer: client / route
- Files: `[number]/useRefreshOnRunsSettle.ts` (new, route folder), `[number]/page.tsx`
- Do: a hook that keeps the previous active-run count in a ref and, on a transition from >0 to 0 of `usePrActiveRuns(prId).data`, calls the existing `useRefreshPrRuns` (or invalidates `queryKeys.reviews(prId)`); called once in `page.tsx`. Must not double-fire with `RunStatus` on the Agent runs tab (an extra invalidation is harmless; do not edit `RunStatus`).
- Skills: frontend-architecture, react-best-practices, next-best-practices, typescript-expert
- Depends on: S12
- Check: `cd client && pnpm typecheck` · `pnpm exec vitest run page`

### S19. (optional, P3) Sticky group header
- Package / layer: client / route component styles
- Files: `SmartDiffGroup/styles.ts`
- Do: only if it is a style constant: `position: "sticky"`, `top: <offset>`, `zIndex`, background. `PrDetailHeader` is sticky with variable height, so a fixed `top` may overlap it — if a correct offset needs measuring (a ref/ResizeObserver), skip this step and note it.
- Skills: frontend-architecture
- Depends on: S12
- Check: `cd client && pnpm typecheck`; visual check on the running dev server (:3000), PR #482 Files changed.

## Contracts and data

- Zod contracts (both copies, byte-identical): `SmartDiffRole` → `z.enum(['core','tests','wiring','docs','boilerplate'])`. `SmartDiff`, `SmartDiffGroup`, `SmartDiffFile`, `SmartDiffResponse` unchanged in shape; `pseudocode_summary` stays optional and absent.
- Migration: no — every table read exists (`pull_requests`, `pr_files`, `reviews`, `findings`); no launch id.
- No new dependency; no `.github/` change (no new cross-package alias).

## Tests

- `server/test/contracts.test.ts` — happy: five-role `SmartDiff` parses; edge: unknown role throws.
- `server/test/smart-diff-domain.test.ts` — classifier table (S2 rows incl. the three disputed ones and the amendment rows); builder (order, empty groups, sort, dedupe, unknown-file drop, empty input); selector (re-run, summary ignored, null agent). No mocks.
- `server/test/smart-diff-service.test.ts` — happy: two agents + re-run; edges: unknown PR → `NotFoundError`, no reviews. In-memory fakes, no `buildApp`.
- `server/test/smart-diff.it.test.ts` — happy: seeded PR #482, body parses with `SmartDiff`, `src/config.ts` core with 12; edges: 404, 422; LLM mock zero calls. Testcontainers Postgres.
- `client/src/components/diff-viewer/helpers.test.ts` — `partitionByKey`, `findingAnchorKey` (three outcomes + patch null).
- `client/.../DiffTab/helpers.test.ts` — bucketing, counts, defaults, toggle keys, filter to PR files.
- `client/.../DiffTab/DiffTab.test.tsx` — happy path, Original order, Accept, hide toggle, smart-diff error; `mockApi` answers comments, reviews, smart-diff explicitly; accepted finding counts.
- `client/src/test/smoke.test.tsx` — unchanged, must stay green.
- `e2e/specs/05-pr-diff.flow.json` — two new waits.

## Verification (whole change)

- server (from `server/`): `pnpm typecheck` · `pnpm deps:validate` · `pnpm exec vitest run --exclude '**/*.it.test.ts'` (do not run while a review is running on the dev DB — existing unit files still call `buildApp`, `server/INSIGHTS.md` 2026-11-27) · `pnpm exec vitest run .it.test` (Docker) · the four greps of onion-architecture "What the checker cannot see" print nothing for `smart-diff/`.
- client: `diff -r server/src/vendor/shared client/src/vendor/shared` (repo root, empty) · from `client/`: `pnpm lint` · `pnpm deps:validate` · `pnpm typecheck` · `pnpm test` · frontend-architecture greps add no line.
- reviewer-core (from `reviewer-core/`): `npm test` · `npm run typecheck`.
- **Not run locally while the dev server is up; CI runs them:** `pnpm build` in `client/`, `./scripts/e2e.sh` (both rewrite the shared `client/.next` and break the dev server on :3000).
- e2e flows that may break: `05-pr-diff` (edited; the "Files changed · N files" title text changes wording only, no flow waits on it); `04-pr-findings` (Agent runs tab untouched — should not break); `02-repo-pulls-detail` (unchanged).
- Manual check on the running dev stack: PR #482 → Files changed: five groups, `src/config.ts` in Core with a red dot, the Stripe finding in the end-of-file block, Accept changes its state, Original order restores the list.

## Risks and open questions

- After a push the latest reviews describe the old head (`ReviewRecord` carries no sha): a card can sit on a shifted line, and a finding on a file no longer in the PR is not shown on this tab. Out of scope.
- Toggling the order or collapsing a group unmounts its file cards: their open state and an unsent comment draft are lost. Accepted.
- The latest-per-agent rule now exists in three places (server pulls, server smart-diff, client); recorded in `server/INSIGHTS.md` (S16).
- The route's `finding_lines` are `start_line` only, while the client anchors by range; the client ignores `finding_lines` (it derives everything from reviews), so they cannot disagree on screen. L08 consumers should know the difference.
- `findingAnchorKey` must be bounded by the rendered lines, not by `end_line` (a finding with a huge range from a model must not loop millions of times).
- `useFindingAction().isPending` is shared, so every card shows pending while one action runs — same as `FindingsPanel` today.
- e2e on PR #482 relies on stored files without `patch`; if the hermetic stack ever fetches patches from GitHub, the finding moves from the end-of-file block onto line 12 — the wait still passes (same title).
- Sticky header (S19) may be skipped if it needs measuring the PR header height.

## Out of scope

`pseudocode_summary`; a real `split_suggestion` and the large-PR banner (`largeTitle`/`largeBody` stay unused); the L08 prompt filter itself; a launch id / migration; any change to the Agent runs tab (`FindingsTab`, `FindingsPanel`, `FindingCard`, `ReviewRunAccordion`, `RunStatus`) or the Intent Layer (`server/src/modules/intent/**`, `IntentCard/**`, `lib/hooks/intent.ts`); `client/src/vendor/ui/**`; `client/README.md` / architecture doc updates beyond `server/README.md` (doc-writer); commits and the PR; architecture and security review, done by separate agents.
