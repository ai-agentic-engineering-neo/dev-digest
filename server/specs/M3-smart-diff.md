# M3 — Smart Diff (server)

Status: built

## Problem

The PR page lists changed files in GitHub's order, so the reviewer has to find
the core change among lock files, tests, config and docs, and finding lines are
only visible on the Agent runs tab. There is no API that says which role each
changed file plays or which lines of it carry a finding.

## Goals

- `GET /pulls/:id/smart-diff` returns the `SmartDiff` contract: the PR's stored
  files grouped by role (core → tests → wiring → docs → boilerplate), with
  per-file `finding_lines` from each agent's latest review.
- A pure, exported `classifyFile(path): SmartDiffRole`, importable with no HTTP
  or DB (a later lesson, L08, uses it as a filter before prompt assembly).
- No model call, no GitHub call, no git call on this route — by construction:
  the service's dependencies are two read ports.

## Non-goals

- `pseudocode_summary` (stays absent), a real `split_suggestion` (always
  `too_big: false`, `proposed_splits: []`), the L08 prompt filter itself.
- A launch / multi-agent run id, any migration, any change to the `reviews`,
  `pulls` or `intent` modules.

## Behaviour

1. `GET /pulls/:id/smart-diff` validates `:id` as a uuid (422 otherwise).
2. The service loads the PR scoped to the caller's workspace; a PR outside it
   or unknown → 404 `NotFoundError('Pull request not found')`.
3. It reads the PR's stored files (`pr_files`, no ORDER BY) and the PR's reviews
   (newest first, with findings).
4. **Counted findings ("findings of the last run")** = the findings of each
   agent's latest review of kind `review`. Key: `agent_id ?? 'none'`. Every
   stored finding counts, accepted and dismissed ones included. A finding whose
   `file` is not one of the PR's stored files is dropped.
   *Decision (user, 2026-11-29):* the data model has no launch entity — one
   "Run review" with N agents writes N `agent_runs` rows and N `reviews` rows
   (`reviews.run_id → agent_runs.id`); `multi_agent_runs` is never written. So
   "the last run" is the project's existing rule: each agent's latest review
   (`pickLatestReviewPerAgent`, `src/modules/pulls/domain.ts:49`; client twin
   `latestFindingsPerAgent`). The smart-diff module has its own copy of the rule
   in its `domain.ts` because `domain-is-pure` forbids a domain file from
   importing another module. Change all three together.
5. Each file is classified by `classifyFile(path)`; the first matching rule wins,
   checked in this order:
   1. **boilerplate**: `*.lock`, `pnpm-lock.yaml`, `package-lock.json`,
      `yarn.lock`, `dist/**`, `build/**`, `**/__snapshots__/**`, `*.snap`,
      `*.generated.*`, `*.min.js`
   2. **tests**: `*.test.ts`, `*.test.tsx`, `*.it.test.ts`, `*.spec.ts`,
      `**/test/**`, `**/tests/**`, `**/__tests__/**`, `e2e/**`
   3. **wiring**: `index.ts`, `index.js`, `*.config.*`, `tsconfig*.json`,
      `.eslintrc*`, `.env*`, `docker-compose*.yml`, `.github/**`, `.claude/**`
   4. **docs**: `*.md`, `docs/**`, `README*`, `CHANGELOG*`, `LICENSE`
   5. **core**: everything else

   Pattern semantics (as in `.gitignore`; case-sensitive; `/` separators):
   - a pattern without `/` matches the **basename** at any depth; `*` is any run
     of characters (possibly empty);
   - `<dir>/**` is anchored at the repo root (`path` starts with `<dir>/`);
   - `**/<dir>/**` matches a whole **directory segment** anywhere, the first one
     included; the last segment (the basename) is never a directory segment.

   The rule list is exactly this; `package.json` is therefore `core`.
6. Response: all five groups, in display order core, tests, wiring, docs,
   boilerplate, empty groups included. Inside a group files are sorted by
   `path`. Each file is `{ path, additions, deletions, finding_lines }`;
   `finding_lines` = the unique `start_line` values of the counted findings on
   that path, ascending. `split_suggestion = { too_big: false, total_lines:
   Σ(additions + deletions) over all files, proposed_splits: [] }`.
7. Before the first review: groups are filled, every `finding_lines` is `[]`.
   A PR with no stored files: five empty groups, `total_lines: 0`.

Safety: paths are author-controlled. The matcher uses no npm package and no
regex; it works with `startsWith` / `endsWith` / `indexOf` on the `*`-split
parts of a pattern, linear in the path length (`INSIGHTS.md` 2026-11-29 regex
entry).

## Changes

- Module: `src/modules/smart-diff/` (new) — `constants.ts` (rule table in check
  order, display order), `domain.ts` (`classifyFile`, `latestReviewPerAgent`,
  `buildSmartDiff`), `ports.ts`, `service.ts` (`SmartDiffService.forPull`),
  `routes.ts`, `index.ts` (exports `classifyFile` only). No `repository.ts`: the
  existing reads `container.pullStore` (`getById`, `filesAndCommits`) and
  `container.reviewRepo.reviewsForPull` satisfy the ports.
- Registry: one import + one entry `smartDiff` in `src/modules/index.ts`.
- Routes: `GET /pulls/:id/smart-diff` — params `IdParams`, response
  `{ 200: SmartDiffResponse }` (`contracts/review-api.ts:174`).
- Tables: none new; reads `pull_requests`, `pr_files`, `reviews`, `findings`.
- Contracts: `SmartDiffRole` becomes
  `z.enum(['core','tests','wiring','docs','boilerplate'])` in
  `src/vendor/shared/contracts/brief.ts` and the client copy (byte-identical).
- Adapters / env vars: none. Prompt slot: none.
- Docs: `README.md` — node in the mermaid module map and a "Smart Diff (M3)"
  section in the style of "PR intent (M3)".

## Acceptance criteria

- [ ] `SmartDiffRole` accepts `core`, `tests`, `wiring`, `docs`, `boilerplate` in both contract copies; the copies are identical.
- [ ] Rule patterns and display order live in one file, `src/modules/smart-diff/constants.ts`.
- [ ] `classifyFile` passes the table test, including `e2e/package-lock.json` → boilerplate, `__tests__/__snapshots__/x.snap` → boilerplate, `e2e/README.md` → tests, `.claude/skills/security/SKILL.md` → wiring; a lock file is boilerplate.
- [ ] `GET /pulls/:id/smart-diff` answers 200 with a body that parses with `SmartDiff`: five groups in the order core, tests, wiring, docs, boilerplate.
- [ ] `finding_lines` reflect each agent's latest `review`-kind review only (a re-run replaces that agent's earlier findings); accepted/dismissed findings count.
- [ ] Works before the first review (`finding_lines` empty) and with no stored files (five empty groups).
- [ ] Unknown PR or PR outside the workspace → 404; malformed id → 422.
- [ ] No LLM, GitHub or git call is made by the route (the it-test's LLM mock records zero calls).
- [ ] `classifyFile` is exported from `src/modules/smart-diff/index.ts`.

## Tests

- `test/smart-diff-domain.test.ts` (unit) — `classifyFile` table (`it.each`);
  `buildSmartDiff` (five groups, order, sort by path, `finding_lines` unique
  ascending, unknown-file findings dropped, `total_lines`, empty input);
  `latestReviewPerAgent` (two agents + a re-run; `summary` kind ignored;
  `agent_id: null` shares one key).
- `test/smart-diff-service.test.ts` (unit, in-memory fake ports) — unknown PR →
  `NotFoundError`; no reviews; two agents plus a re-run of one.
- `test/smart-diff.it.test.ts` (integration, Testcontainers) — seeded PR #482:
  200 body parsed by `SmartDiff`, `src/config.ts` in core with line 12; 404;
  422; LLM mock records no call.
- `test/contracts.test.ts` — the `SmartDiff` case covers the new roles.

New unit tests do not call `buildApp` (stale-run reaper, `INSIGHTS.md`
2026-11-27). See [`TESTING.md`](../../TESTING.md).

## Related specs

- [client/specs/M3-smart-diff.md](../../client/specs/M3-smart-diff.md)
- [M3-intent-layer.md](M3-intent-layer.md) (first half of roadmap row M3; not changed)

## Open questions

- None blocking. Known limit: `ReviewRecord` carries no head sha, so after a push
  the latest reviews may describe the previous head (see the client spec).
