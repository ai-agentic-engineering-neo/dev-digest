# Blast radius (server)

**Status:** implemented on `feat/hw4-mentor-feedback` in steps A `211186c`, B `05680e9`, C `b4eec67`;
merge not stated · client side: `client/specs/blast-radius.md`

How it works today, with code links: [`../docs/blast-radius.md`](../docs/blast-radius.md). Plans:
`docs/plans/2026-12-06-blast-radius.md` (A, B) and `docs/plans/2026-12-06-blast-radius-c.md` (C).
A live check on the dev stack (`curl`, log line) is not recorded here.

## Goal
The PR page shows what else a PR can break: its changed symbols, their callers (`file:line`), and the
HTTP endpoints and cron jobs that depend on them. It also lists earlier merged PRs that touched the same
files. The first part reads only the prebuilt code index; the second reads GitHub. No model is called.

## Scope
In (built):
- Module `server/src/modules/blast/` in onion rings, one entry in `composition.ts`.
- `GET /pulls/:id/blast` (answers `BlastRadius`) and `GET /pulls/:id/history` (answers `PrHistory`).
- Change of the repo-intel facade `getBlastRadius`: cap per symbol, endpoint depth, honest
  `degraded`/`reason`, `indexedSha`.
- `BlastRadius` contract with optional `degraded`, `reason`, `indexed_sha`, and `rank` on each
  `DownstreamImpact` (both copies of `vendor/shared`).
- Port method `GitHubClient.listPullsTouchingFiles` (both copies of `vendor/shared/adapters.ts`), Octokit
  implementation, `MockGitHubClient` support.

Out:
- Any LLM summary (`PrHistory.notes` is always `''`).
- Migrations and schema changes; a cache of the history in the DB.
- Attribution of endpoints to a single caller (edges run from the symbol; the contract has endpoints per group).
- Moving the flat repo-intel into rings.
- `mcp-server` code: it reads the same `GET /pulls/:id/blast`; its docs are in `mcp-server/README.md`.

## Design
Route, use case, ports, mapper, limits, degraded rules and error table are in
[`../docs/blast-radius.md`](../docs/blast-radius.md); they are not repeated here.

Decisions:
- The facade of `repo-intel` was edited, against the rule "do not edit other modules": the
  traps (global cap, hidden `partial`, `no_data` for a switched-off flag) were in the facade, and blast is
  its only consumer. Recorded in `server/src/modules/repo-intel/insights.md`.
- Endpoint depth is `BFS_DEPTH` (2): accepted by the user as the planner's default.
- Prior PRs use GraphQL, one request per page view; chosen over REST per file, the local DB and the clone.

## Acceptance

### Step A (index only)
| Criterion | Evidence |
|---|---|
| Route answers the `BlastRadius` contract with callers, lines, endpoints, crons and `indexed_sha`; the declaring file is not a caller | `server/test/blast.it.test.ts:156` |
| `partial` index gives `degraded: true`, `reason: 'index_partial'`, data still present | `server/test/blast.it.test.ts:180` |
| Unknown PR and PR of another workspace give 404 `not_found` | `server/test/blast.it.test.ts:198`, `:205` |
| The facade is asked exactly once per request | `server/test/blast.it.test.ts:223`; `server/test/blast-use-case.test.ts` |
| Grouping, summary, de-duplication, own-file exclusion | `server/test/blast-domain.test.ts` |
| DTO keeps `degraded`, `reason`, `indexed_sha` | `server/test/blast-dto.test.ts` |
| Cap 20 per symbol, `partial`, `flag_off`, `index_failed`, depth 2 | `server/test/repo-intel-blast-facade.test.ts` |
| One log line `blast: read prebuilt repo-intel index` | `server/src/modules/blast/application/get-pr-blast-radius.ts:19` |

### Step B (rank)
`rank` per group and the sort by it (`server/src/modules/blast/domain/blast-map.ts:126`); `rank` in the DTO
(`server/src/modules/blast/http/dto.ts:13`); contract field `server/src/vendor/shared/contracts/brief.ts:37`.
The UI parts of B are in the client spec.

### Step C (prior PRs)
| Criterion | Evidence |
|---|---|
| 200 `PrHistory`: merged PRs only, current PR left out, one GitHub call on the base | `server/test/prior-pulls.it.test.ts:124` |
| Empty `pr_files` gives `{ history: [] }`, GitHub not called | `server/test/prior-pulls.it.test.ts:155` |
| 404 for unknown PR and for another workspace | `server/test/prior-pulls.it.test.ts:166`, `:175` |
| 422 `validation_error` for an id that is not a uuid | `server/test/prior-pulls.it.test.ts:187` |
| 400 `github_unavailable` without a token | `server/test/prior-pulls.it.test.ts:194` |
| 502 `external_service_error`, no GitHub text in the body | `server/test/prior-pulls.it.test.ts:201` |
| `/blast` does not call GitHub | `server/test/prior-pulls.it.test.ts:217` |
| Merge and sort rules; limits | `server/test/prior-pulls-domain.test.ts` |
| One source call, 404, log without titles | `server/test/prior-pulls-use-case.test.ts` |
| Paths only as variables, parse of aliases | `server/test/github-path-history-query.test.ts` |
| Error translation without leaking text | `server/test/prior-pulls-source.test.ts` |

Unit test files were listed by name; their individual assertions were not re-read for this spec.

## Deviations from the plans
- Invalid `:id` answers **422** `validation_error`, not 400 as plan A (AC-15) said. The `IdParams` schema is
  validated by the framework, which maps to 422 (`server/src/http/error-status.ts:10`; comment at
  `server/test/blast.it.test.ts:215`). Plan C already says 422.
- The builder `buildPathHistoryQuery` returns `n` (commits per path) among its variables; the Octokit method
  only adds `owner`, `name`, `ref` (`server/src/adapters/github/path-history-query.ts:34`,
  `server/src/adapters/github/octokit.ts:379`).
- The facade private method is `persistentBlast` (plan A: `tryPersistentBlast`), and it receives the index
  state read once by `getBlastRadius` (`server/src/modules/repo-intel/service.ts:225`).

## Open items
Status is the line under the title. Not recorded in the repository documents: live check on the dev stack and a screenshot (steps 14 and 13
of the plans); a live `partial` or `flag_off` demo was
deliberately left to the demo stage.
