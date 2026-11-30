# M4 — Smart Diff

Status: draft

## Goal

Reviewers read a PR faster when the files that carry the change come first and
generated or lock files get out of the way. Smart Diff classifies every changed
file by **role** and returns the PR's files grouped in a fixed order, with the
lines that carry review findings. The server derives this deterministically from
data it already has. It never calls a model, so it works before the first review.

## Scope

- New onion module `src/modules/smart-diff/` (owns no table):
  - `constants.ts`: `ROLE_ORDER` (display order) and `ROLE_RULES` (classifier
    patterns in match order). This is the only place the patterns live.
  - `helpers.ts`: pure `classifyFile(path)` and `buildSmartDiff(files, findings)`.
    They have no HTTP, DB or model dependency, so a later milestone (L08) can
    reuse the classifier as a prompt pre-filter.
  - `ports.ts` / `service.ts` / `routes.ts`, wired as `container.smartDiff`.
- `reviews` repository: a read method `findingAnchorsForPull(prId)` (file,
  start line, dismissed flag of every finding of every review of the PR).
- Contract: `SmartDiffRole` gains `tests` and `docs` in both vendored copies of
  `@devdigest/shared`.
- Client side: [client/specs/M4-smart-diff.md](../../client/specs/M4-smart-diff.md).

## Contracts

### `@devdigest/shared`

`contracts/brief.ts`: `SmartDiffRole = z.enum(['core','tests','wiring','docs','boilerplate'])`.
`SmartDiffFile`, `SmartDiffGroup`, `SmartDiff` and `SmartDiffResponse`
(`contracts/review-api.ts`) are unchanged. Both copies (`server/src/vendor/shared`,
`client/src/vendor/shared`) stay identical for `brief.ts`.

### API

`GET /pulls/:id/smart-diff` → `200 SmartDiffResponse` (declared as the route's
response schema).

- Files: the PR's persisted files, the same `pr_files` rows `GET /pulls/:id`
  serves and refreshes. Smart Diff itself never calls GitHub.
- Findings: all findings of all reviews of the PR (every run of every agent).
- `422` for a non-uuid id; `404` for an unknown PR or a PR outside the workspace.
- No model call, no write.

### Classifier (first match wins)

Paths are repo-relative with `/` separators. Glob semantics: a pattern without
`/` matches the file's basename at any depth; a pattern starting with `**/`
matches at any depth; any other pattern containing `/` is anchored at the repo
root. Matching is case-sensitive.

| # | Role | Patterns |
|---|------|----------|
| 1 | boilerplate | `*.lock`, `pnpm-lock.yaml`, `package-lock.json`, `yarn.lock`, `dist/**`, `build/**`, `**/__snapshots__/**`, `*.snap`, `*.generated.*`, `*.min.js` |
| 2 | tests | `**/*.test.ts`, `**/*.test.tsx`, `**/*.it.test.ts`, `**/*.spec.ts`, `**/test/**`, `**/tests/**`, `**/__tests__/**`, `e2e/**` |
| 3 | wiring | `index.ts` / `index.js` barrels, `*.config.*`, `tsconfig*.json`, `.eslintrc*`, `.env*`, `docker-compose*.yml`, `.github/**`, `.claude/**` |
| 4 | docs | `**/*.md`, `docs/**`, `README*`, `CHANGELOG*`, `LICENSE` |
| 5 | core | everything else |

Required edge cases: `src/__tests__/__snapshots__/x.snap` → boilerplate;
`.claude/skills/security/SKILL.md` → wiring; `e2e/README.md` → tests.

### Grouping (`buildSmartDiff`)

- `groups`: always five, in `ROLE_ORDER` = core → tests → wiring → docs →
  boilerplate. Empty groups are included with `files: []`.
- Files keep the GitHub order inside a group.
- `SmartDiffFile`: `path`, `additions`, `deletions`, `finding_lines` = the sorted,
  de-duplicated `start_line` values of the file's **non-dismissed** findings
  (accepted findings count). `pseudocode_summary` is not set.
- `split_suggestion = { too_big: false, total_lines: Σ(additions + deletions), proposed_splits: [] }`.

## Acceptance criteria

P1
- [ ] The response has five groups in the order core → tests → wiring → docs → boilerplate.
- [ ] A lock file (`pnpm-lock.yaml`, `package-lock.json`, `yarn.lock`, `*.lock`) is in boilerplate.
- [ ] After a review run, a file with a non-dismissed finding has that finding's `start_line` in `finding_lines`.

P2
- [ ] Patterns and role order live in one constants file (`smart-diff/constants.ts`), covered by a table test (path → role) that includes the three edge cases.
- [ ] The route body parses with `SmartDiffResponse`; `SmartDiffRole` is extended identically in both vendored copies.
- [ ] Viewing Smart Diff never calls a model: the service has no LLM dependency, and the route test asserts the mock provider recorded no calls.
- [ ] Dismissed findings are excluded from `finding_lines`; `total_lines` is the sum of additions + deletions; empty groups are present.
- [ ] The route works for a PR with no reviews (all `finding_lines` empty) and returns 404 for an unknown PR.

## Out of scope

- Real `split_suggestion` logic (`too_big` is always `false`, no proposed splits).
- `pseudocode_summary`.
- Any change to `reviewer-core` or to the review run.
