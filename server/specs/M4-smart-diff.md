# M4 — Smart Diff (server: spec + approved development plan)

Status: approved 2026-12-01, branch `feat/m4-smart-diff` ·
UI counterpart: [client/specs/M4-smart-diff.md](../../client/specs/M4-smart-diff.md) (steps S5–S8)

## Background
The PR "Files changed" tab lists files in GitHub order, so lock files sit next to business logic, and agent findings
live only on the Agent runs tab. Smart Diff sorts files by role and shows review results inside the diff.

## Requirements (spec source, all P1)
- **R1** Files changed shows groups in fixed order core → tests → wiring → docs → boilerplate; each header has the
  role label, a one-line description and "N files".
- **R2** Lock files are boilerplate. docs and boilerplate groups are collapsed on open; the other groups are expanded
  and the files inside follow `AUTO_EXPAND_MAX_LINES`.
- **R3** After a review, a group header shows "● K" before "N files", K = number of files in the group with ≥1
  finding (not the number of findings). Hidden when K = 0.
- **R4** A file card shows a dot (no number) next to the path when the file has findings, separate from the
  GitHub-comment counter.
- **R5** Under the line at `finding.start_line` an expanded file renders a finding card like on Agent runs
  (severity, title, rationale, suggested fix, Accept / Dismiss). The line gets a left colour stripe and a right label:
  CRITICAL → blocker, WARNING → warning, SUGGESTION → suggestion.
- **R6** A Smart order / Original order toggle; Original order is the flat GitHub order.
- **R7** Grouping never calls a model: it is a deterministic path classifier.

## User decisions (binding)
- **D1 Classifier.** Pure `classifyFile(path): SmartDiffRole`; patterns and role order in `constants.ts`; importable
  without HTTP (L08 will reuse it to filter files before prompt assembly). First matching rule wins, match order:
  1. boilerplate — `*.lock`, `pnpm-lock.yaml`, `package-lock.json`, `yarn.lock`, `dist/**`, `build/**`,
     `**/__snapshots__/**`, `*.snap`, `*.generated.*`, `*.min.js`
  2. tests — `**/*.test.ts(x)`, `**/*.it.test.ts`, `**/*.spec.ts`, `**/test/**`, `**/tests/**`, `**/__tests__/**`, `e2e/**`
  3. wiring — `index.ts`/`index.js` barrels, `*.config.*`, `tsconfig*.json`, `.eslintrc*`, `.env*`,
     `docker-compose*.yml`, `.github/**`, `.claude/**`
  4. docs — `**/*.md`, `docs/**`, `README*`, `CHANGELOG*`, `LICENSE`
  5. core — everything else

  Recorded edge cases: `x/__tests__/__snapshots__/x.snap` → boilerplate (snapshot rule is above tests);
  `.claude/skills/security/SKILL.md` → wiring (agent-behaviour markdown, `.claude/**` is above docs);
  `e2e/README.md` → tests (starter order kept).
- **D2 Contract.** `SmartDiffRole` gains `tests` and `docs` in both `vendor/shared/contracts/brief.ts` copies,
  which stay byte-identical.
- **D3 Route.** `GET /pulls/:id/smart-diff` returns only non-empty groups in role order; files keep GitHub order inside
  a group; `finding_lines` = sorted unique `start_line`s; `split_suggestion = { too_big: false,
  total_lines: Σ(additions + deletions), proposed_splits: [] }`; no `pseudocode_summary`.
- **D4 Which findings — Rule L** (chosen by the user 2026-12-01, same rule as the PR-list FINDINGS column in
  `modules/pulls/routes.ts`): take the PR's reviews with `kind = 'review'`, newest first, and keep the latest review
  of each agent (a review with `agent_id = null` counts on its own). A finding belongs to a file when
  `finding.file === file.path` (exact match; `groundFindings` already keeps only diff paths). Findings for files
  outside the PR are ignored.
  - `finding_lines`, file dots and the "● K" counter use only **non-dismissed** findings of those reviews.
  - Inline cards show **all** findings of those reviews; dismissed ones are muted, as on Agent runs.
  - A re-run therefore never stacks two cards on one line.
- **D5** Dots, counters and inline cards are computed on the client from `usePrReviews` with Rule L (one source, so
  they agree, and they work in Original order and when smart-diff fails). Smart-diff supplies the grouping; its
  `finding_lines` follow the same rule and are pinned by the `.it` test.
- **D6** i18n in `client/messages/en/prReview.json` → `smartDiff`.
- **D7** While smart-diff loads or on error, the UI falls back to Original order; the diff is never blocked.

## Constraints
- New module `server/src/modules/smart-diff/`: `constants.ts`, `domain.ts` (Domain), `ports.ts`, `service.ts`
  (Application), `repository.ts` (Infrastructure), `routes.ts` (HTTP), `module.ts` (Composition), `index.ts`
  (public API: `classifyFile`, `SMART_DIFF_ROLE_ORDER`). Must pass `pnpm lint:arch` without growing the baseline.
- No glob library in `server/package.json` → anchored, linear regexes (no nested quantifiers). A pattern without `/`
  matches the basename at any depth; `x/**` is anchored at the repo root; `**/x/**` matches a segment anywhere.
- No DB schema change, no migration, no model call, no GitHub call.

## Steps (skill map in brackets)
**S1 Extend SmartDiffRole** [zod, onion-architecture / frontend-ui-architecture for the client copy]
- Files: `server/src/vendor/shared/contracts/brief.ts`, `client/src/vendor/shared/contracts/brief.ts`,
  `server/test/contracts.test.ts`.
- Change: `z.enum(['core','tests','wiring','docs','boilerplate'])`; contract test that `tests` and `docs` parse.
- Acceptance: both copies byte-identical; server, client and reviewer-core typecheck.
- Verify: `diff server/src/vendor/shared/contracts/brief.ts client/src/vendor/shared/contracts/brief.ts`;
  server `pnpm typecheck && pnpm exec vitest run test/contracts.test.ts`; client `pnpm typecheck`;
  reviewer-core `npm run typecheck`.

**S2 Classifier + builder, tests first** [onion-architecture]
- Files: create `server/src/modules/smart-diff/constants.ts`, `domain.ts`, `server/test/smart-diff-domain.test.ts`.
- Change:
  - `constants.ts`: `SMART_DIFF_ROLE_ORDER` (display order) and `ROLE_RULES: readonly { role; patterns: readonly RegExp[] }[]`
    in match order (D1).
  - `domain.ts`:
    - `classifyFile(path): SmartDiffRole` — first match wins, else `core`.
    - `selectFindingLocations(rows)` — applies Rule L to rows
      `{ reviewId, agentId, reviewCreatedAt, file, startLine, dismissed }` and returns non-dismissed
      `{ file, startLine }`.
    - `buildSmartDiff(files: {path, additions, deletions}[], findings: {file, startLine}[]): SmartDiff` — role
      order, non-empty groups only, input order inside a group, sorted unique `finding_lines` per exact path,
      minimal `split_suggestion`, no `pseudocode_summary`.
- Acceptance: table-driven `it.each` with at least:
  - boilerplate: `server/pnpm-lock.yaml`, `yarn.lock`, `Cargo.lock`, `dist/app.js`,
    `x/__tests__/__snapshots__/x.snap`, `api.generated.ts`, `vendor/a.min.js`;
  - tests: `server/test/foo.it.test.ts`, `src/a.test.tsx`, `src/a.spec.ts`, `tests/x.ts`, `src/__tests__/a.ts`,
    `e2e/README.md`;
  - wiring: `client/src/components/diff-viewer/index.ts`, `vitest.config.ts`, `server/tsconfig.json`,
    `.eslintrc.cjs`, `.env.example`, `docker-compose.yml`, `.github/workflows/ci.yml`,
    `.claude/skills/security/SKILL.md`;
  - docs: `docs/specs/x.md`, `server/INSIGHTS.md`, `README`, `CHANGELOG.md`, `LICENSE`;
  - core: `server/src/modules/smart-diff/domain.ts`, `client/package.json`.
  Builder cases: role order, empty groups dropped, input order kept, unique sorted lines, unknown files ignored,
  totals. Rule L cases: two reviews of one agent → only the newest counts; two agents → both count; null agent counts
  alone; dismissed excluded.
- Verify: server `pnpm exec vitest run test/smart-diff-domain.test.ts && pnpm lint:arch`.

**S3 Ports, repository, service, composition** [onion-architecture; drizzle-orm-patterns for repository.ts]
- Files: create `ports.ts`, `service.ts`, `repository.ts`, `module.ts`, `index.ts`, `server/test/smart-diff-service.test.ts`.
- Change:
  - `SmartDiffRepository { findPull(ws, prId); listFiles(ws, prId); listFindingRows(ws, prId) }`.
  - `DrizzleSmartDiffRepository(db: DbOrTx)`: `pr_files ⋈ pull_requests` scoped by workspace;
    `findings ⋈ reviews` where `reviews.pr_id = prId AND reviews.workspace_id = ws AND reviews.kind = 'review'`,
    returning the row shape `selectFindingLocations` takes.
  - `SmartDiffService({ repo }).get(ws, prId)`: `NotFoundError('Pull request not found')` for an unknown PR, else
    `buildSmartDiff(files, selectFindingLocations(rows))`.
  - `makeSmartDiffModule(container)` is stateless. `index.ts` exports `classifyFile`, `SMART_DIFF_ROLE_ORDER` and the
    `SmartDiffService` type.
- Acceptance: service test with an in-memory fake that `implements` the port (404 path, pass-through). `lint:arch` clean.
- Verify: server `pnpm typecheck && pnpm exec vitest run test/smart-diff-service.test.ts && pnpm lint:arch`.

**S4 Route + registry + integration test** [onion-architecture, fastify-best-practices]
- Files: create `server/src/modules/smart-diff/routes.ts`, `server/test/smart-diff.it.test.ts`; modify
  `server/src/modules/index.ts`.
- Change: `GET /pulls/:id/smart-diff`, `schema: { params: IdParams, response: { 200: SmartDiffResponse } }`;
  handler = `getContext` → `service.get`.
- Acceptance: `.it` test (`buildApp` with `secrets: new MockSecretsProvider({})`, `MockGitClient`,
  `MockGitHubClient({ pulls: [] })`, pattern from `agent-stats.it.test.ts`) seeds a PR whose `pr_files` cover all five
  roles incl. `server/pnpm-lock.yaml`, and reviews: two runs of one agent (older one has a finding that must not
  count), a second agent, two findings on one line, one dismissed finding, one finding for a file outside the PR.
  Asserts 200, group order, lockfile → boilerplate, unique sorted `finding_lines`, `total_lines`, Rule L, 404 for an
  unknown PR, 422 for a non-uuid id.
- Verify: server `DOCKER_HOST=$(docker context inspect --format '{{.Endpoints.docker.Host}}') pnpm exec vitest run test/smart-diff.it.test.ts`
  (0 skipped), then `pnpm test`, `pnpm lint:arch`.

## Test plan
- server: `test/smart-diff-domain.test.ts`, `test/smart-diff-service.test.ts`, `test/smart-diff.it.test.ts`,
  `test/contracts.test.ts`. Commands: `pnpm typecheck`, `pnpm exec vitest run --exclude '**/*.it.test.ts'`,
  `pnpm exec vitest run .it.test` (Docker, 0 skipped), `pnpm lint:arch`.
- reviewer-core: `npm run typecheck`.

## Out of scope
LLM pseudocode summaries, split-suggestion logic, Agent runs tab behaviour, DB schema changes, reviewer-core prompt
filtering (L08), head-SHA checks for findings from older runs.

## Risks
- `pr_files` has no ordering column: server order inside a group is insertion order, not guaranteed. The client
  re-sorts by `pr.files` index; the `.it` test asserts membership and group order only.
- `GET /pulls/:id` deletes and re-inserts `pr_files`; a concurrent smart-diff read can see a partial list. The client
  falls back to Original order (D7) and recovers on refetch.
- Findings from a run on an older head SHA can point at moved lines.
- Root-anchored `dist/**`/`build/**` leave `server/dist/x.js` in core; manifests such as `package.json` are core.

## Status / deviations
Implemented 2026-12-01 (planner → implementer → architecture-reviewer ∥ plan-verifier).
- **S3 join (plan bug fixed):** the repository joins `reviews ⟕ findings` (LEFT JOIN, nullable `file`/`startLine`),
  not `findings ⋈ reviews`. With the inner join an agent whose newest review has zero findings drops out, and its
  older review's findings count again, which breaks Rule L. Covered by a domain test and by agent C in
  `test/smart-diff.it.test.ts` (an inner-join mutant fails that test).
- **Tie-break:** reviews with equal `created_at` are ordered by id descending on both sides (server
  `selectFindingLocations`, client `selectDiffFindings`), found by architecture-reviewer and plan-verifier.
- Rule L now has three copies (pulls list route, smart-diff domain, client helper). Follow-up: let the server mark
  which reviews count under Rule L and drop the client copy.
