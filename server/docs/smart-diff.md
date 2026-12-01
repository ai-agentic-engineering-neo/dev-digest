# Smart Diff (server)

How `GET /pulls/:id/smart-diff` groups the files of a PR by role and attaches finding lines. No
model is called: a file's role comes from its path. The UI that uses the answer is described in
[`../../client/docs/pr-page-data-flow.md`](../../client/docs/pr-page-data-flow.md#files-changed-smart-diff);
the decisions behind the rules are in [`../specs/m3-smart-diff.md`](../specs/m3-smart-diff.md).

Paths below are shortened: `REV/` = `server/src/modules/reviews/`.

## Request flow

```mermaid
sequenceDiagram
  participant UI as Client (Files changed)
  participant RT as smartDiffRoutes
  participant UC as GetSmartDiff
  participant RD as DrizzleSmartDiffReader
  participant DOM as buildSmartDiff
  UI->>RT: GET /pulls/:id/smart-diff
  RT->>UC: execute(workspaceId, prId)
  UC->>RD: pullExists
  alt PR not in this workspace
    UC-->>RT: NotFoundError
    RT-->>UI: 404
  else PR found
    UC->>RD: listFiles and listReviewFindings
    RD-->>UC: files by path, reviews newest first
    UC->>DOM: files and reviews
    DOM-->>UC: SmartDiffPlan
    UC-->>RT: SmartDiffPlan
    RT-->>UI: 200 SmartDiff (toSmartDiffDto)
  end
```

| Step | Where |
|---|---|
| Route, `SmartDiffResponse` as the response schema, workspace from `getContext` | `server/src/modules/reviews/http/smart-diff.routes.ts:12` (`app.get`) |
| Wiring: the module builds the use case with the Drizzle reader as its only dependency and registers the route | `server/src/modules/reviews/index.ts:49` (`getSmartDiff`), `server/src/modules/reviews/index.ts:55` (`smartDiffRoutes`) |
| Use case: 404 check, then the two reads | `server/src/modules/reviews/application/get-smart-diff.ts:9` (`execute`) |
| Port | `server/src/modules/reviews/application/ports.ts:58` (`SmartDiffReader`) |
| Reads: `pr_files` ordered by path; reviews of the PR and workspace ordered by `created_at` descending, then their findings | `server/src/modules/reviews/infrastructure/drizzle-smart-diff.reader.ts:18` (`listFiles`), `server/src/modules/reviews/infrastructure/drizzle-smart-diff.reader.ts:31` (`listReviewFindings`) |
| Rules | `server/src/modules/reviews/domain/smart-diff.ts:30` (`buildSmartDiff`) |
| Domain plan to the contract | `server/src/modules/reviews/http/smart-diff.dto.ts:4` (`toSmartDiffDto`) |

## Roles

`classifyFile(path)` returns the role of the first rule that matches, and `core` when none does:
`REV/domain/smart-diff.ts:21` (`classifyFile`). The patterns are in one place,
`REV/domain/constants.ts:7` (`ROLE_RULES`). They are case-sensitive.

| Checked | Role | Matches |
|---|---|---|
| 1 | `boilerplate` | `*.lock`, `pnpm-lock.yaml`, `package-lock.json`, `yarn.lock`, anything under `dist/`, `build/` or `__snapshots__/`, `*.snap`, `*.generated.*`, `*.min.js`, anything under `db/migrations/meta/` |
| 2 | `tests` | `*.test.ts`, `*.test.tsx`, `*.spec.ts`, anything under `test/`, `tests/` or `__tests__/`, anything under the root `e2e/` |
| 3 | `wiring` | `index.ts`, `index.js`, `package.json`, `*.config.*`, `tsconfig*.json`, `.eslintrc*`, `.env*`, `docker-compose*.yml`, anything under `.github/` or `.claude/` |
| 4 | `docs` | `*.md`, anything under `docs/`, file names starting with `README` or `CHANGELOG`, `LICENSE` |
| none | `core` | everything else |

The check order differs from the display order, which is `core`, `tests`, `wiring`, `docs`,
`boilerplate` (`REV/domain/constants.ts:3`, `ROLE_ORDER`). What follows from "first match wins":

- `src/__tests__/a.snap` is `boilerplate`, not `tests`.
- `.claude/skills/zod/SKILL.md` is `wiring`, not `docs`.
- `e2e/README.md` is `tests`, not `docs`.
- `dist/package.json` is `boilerplate`, not `wiring`.
- SQL migrations are `core`; only the generated `meta/` files are `boilerplate`.

The table test is `server/test/smart-diff.test.ts:17` (`classifyFile`).

## Which findings count

1. `pickLatestReviews` takes the newest-first list, drops everything that is not
   `kind: 'review'`, and keeps the first review of each `agent_id`. All reviews without an agent
   form one group, so only the newest of them is kept: `REV/domain/latest-reviews.ts:7`
   (`pickLatestReviews`). The reader selects `kind` but does not filter on it.
2. There is no run status filter: a review counts whatever the state of its run.
3. Dismissed findings are left out; accepted ones stay: `REV/domain/smart-diff.ts:34`
   (`dismissed`).
4. `finding_lines` of a file is the sorted set of `start_line` values of those findings whose
   `file` equals the file's path.

The client applies the same review rule to the review records it shows. Both sides are tested
against one case table, `server/test/fixtures/latest-review-cases.ts:17`
(`LATEST_REVIEW_CASES`).

Who writes `reviews` rows today:

- A review run stores `kind: 'review'` with the agent's id: `server/src/modules/reviews/run-executor.ts:296` (`insertReview`).
- The seed stores one `kind: 'review'` row without an agent: `server/src/db/seed.ts:136` (`review`).
- Nothing writes `kind: 'summary'`.
- `reviews.agent_id` has no foreign key (`server/src/db/schema/reviews.ts:19`, `agentId`), so the
  review of a deleted agent keeps its `agent_id` and still counts as that agent's latest.

The PR list uses a different rule for its FINDINGS column: see
[pr-list-aggregates.md](pr-list-aggregates.md) and the comparison in the
[spec](../specs/m3-smart-diff.md#latest-review).

## Response

The contract is `SmartDiff`: `server/src/vendor/shared/contracts/brief.ts:105` (`SmartDiff`).

- `groups` always has all five roles in display order; a role without files has an empty list.
- Each file has `path`, `additions`, `deletions` and `finding_lines`. `pseudocode_summary` is not
  filled.
- `split_suggestion` is always `{ too_big: false, proposed_splits: [] }`; `total_lines` is the sum
  of additions and deletions over the PR files: `REV/http/smart-diff.dto.ts:15`
  (`split_suggestion`).

## Pitfalls

- The file list is whatever `pr_files` holds. `GET /pulls/:id` replaces those rows from GitHub
  (`server/src/modules/pulls/infrastructure/drizzle-pull-detail.repository.ts:36`, `prFiles`), so a PR whose page was never opened can
  answer with five empty groups.
- GitHub is asked for one page of 100 files, without pagination
  (`server/src/adapters/github/octokit.ts:80`, `listFiles`). Smart Diff does not see the rest of a
  larger PR.
