# Legacy violations and migration order

Snapshot 2026-11-29: **15 known violations** (down from 19) in `server/.dependency-cruiser-known-violations.json`. They are ignored by CI, but every one is a debt. Rule: **touch it, fix it**. When a PR changes one of these files, fix that file's violations in the same PR and shrink the baseline (the ratchet fails CI if you leave a fixed entry in).

| # | File | Violation | Rule | Fix |
|---|---|---|---|---|
| ~~1~~ | ~~`modules/pulls/routes.ts`~~ | ✅ fixed 2026-11-29: now the reference module (`PullsService` + `PullsRepository` + `PullsStore` port, `container.pulls`) | F1, R1 | |
| ~~2~~ | ~~`modules/polling/routes.ts`~~ | ✅ fixed 2026-11-29: folded into `pulls` (`POST /repos/:id/poll` → `PullsService.syncFromGitHub`), one sync implementation | F1, R1 | |
| 3 | `modules/settings/routes.ts` | Drizzle in a route | F1, R1 | `SettingsService` + repository |
| 4 | `modules/workspace/routes.ts` | Drizzle in a route | F1, R1 | Service + repository |
| 5 | `modules/settings/feature-models.ts` | Drizzle in module logic | R1 | Move queries to a settings repository |
| 6 | `modules/reviews/run-executor.ts` | `db/schema`, `db/rows` in the orchestrator | R1, D2 | Queries → `reviews/repository/*`; take DTOs. Also the insertReview + insertFindings transaction |
| 7 | `modules/reviews/diff-loader.ts` | `db/schema` | R1 | Query via repository |
| 8 | `modules/reviews/service.ts` | `AgentRow` from `db/rows` | D2 | Use the `Agent` DTO or a module type |
| 9 | `modules/reviews/helpers.ts` | types from `./repository` (`FindingRow`, `PullRow`, `ReviewRow`) | L2, D2 | Mappers that take rows move next to the repository |
| 10 | `modules/agents/helpers.ts` | `AgentRow`, `AgentVersionRow` from `./repository` | L2, D2 | Same as #9 |
| 11 | `modules/repos/helpers.ts` | `db/schema` (`toRepoDto` row typing) | L2, R1 | Move `toRepoDto` into `repos/repository.ts` |
| 12 | `modules/repos/service.ts` | `../repo-intel/constants.js` (job kinds) | B1 | Expose job kinds via `modules/_shared` or the `RepoIntel` facade |

Not violations (allowed by design): `adapters/auth/local.ts` and `platform/jobs.ts` read and write the DB as driven adapters. `repo-intel/pipeline/rank.ts` uses `graphology`, a pure library.

## Suggested order

1. **Transactions** (data safety, see `docs/improvement-plan.md` 1.2): ✅ agents create/update/setSkills via `container.uow` (`agents-atomic.it.test.ts`). Still open: review + findings in `run-executor.ts`.
2. **`pulls` + `polling`** (#1, #2): ✅ done. Still open: batch upsert instead of row-by-row (`improvement-plan.md` 1.3).
3. **Row types out of helpers/services** (#8–#11): mechanical, low risk.
4. **`settings`, `workspace`, `reviews` internals** (#3–#7).
5. **Cross-module constant** (#12).

Each step: refactor (copy the `pulls` shape) → `pnpm typecheck` → unit + integration → `depcruise-baseline` to shrink → `node scripts/check-arch-baseline.mjs` → commit.
