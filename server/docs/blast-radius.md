# Blast radius and prior PRs

How `GET /pulls/:id/blast` and `GET /pulls/:id/history` work today. Both routes live in the
onion module `server/src/modules/blast/` (`domain/ application/ infrastructure/ http/`). What was
built and how it is accepted: [`../specs/blast-radius.md`](../specs/blast-radius.md). The card that
shows them: [`../../client/docs/pr-page-data-flow.md`](../../client/docs/pr-page-data-flow.md#blast-radius-and-prior-prs).
The facade behind blast: [`../src/modules/repo-intel/README.md`](../src/modules/repo-intel/README.md).

## Blast radius: route to mapper

```mermaid
sequenceDiagram
  autonumber
  participant C as Client / MCP
  participant R as http/routes.ts
  participant U as GetPrBlastRadius
  participant P as DrizzlePullChangedFilesReader
  participant F as repoIntel facade getBlastRadius
  participant M as domain mapBlast
  C->>R: GET /pulls/:id/blast
  R->>U: execute(workspaceId, prId)
  U->>P: load(workspaceId, prId)
  P-->>U: repoId and changed file paths, or null
  Note over U: null becomes NotFoundError (404)
  U->>F: getBlastRadius(repoId, files), once
  F-->>U: flat answer (callers carry viaSymbol)
  U->>M: mapBlast(flat)
  M-->>U: BlastMap
  Note over U: one logger.info line
  U-->>R: BlastMap
  R-->>C: toBlastDto, checked by response schema BlastRadius
```

Legend: solid arrows are calls, dashed arrows are returns, notes are rules of the step.

| Step | What happens | Where |
|---|---|---|
| Route | `GET /pulls/:id/blast`, `params: IdParams`, `response: { 200: BlastRadius }`, one use case call, then `toBlastDto` | `server/src/modules/blast/http/routes.ts:18` (`blastRoutes`) |
| Scope | The PR is read by `(workspaceId, id)`, then its `pr_files` paths in path order. A PR of another workspace is `null` | `server/src/modules/blast/infrastructure/drizzle-pull-changed-files.reader.ts:10` (`load`) |
| 404 | `null` becomes `NotFoundError('Pull request not found')`, so the facade is not called | `server/src/modules/blast/application/get-pr-blast-radius.ts:14` (`execute`) |
| Facade | exactly one `index.getBlastRadius(repoId, files)` per request, also for an empty file list | `server/src/modules/blast/application/get-pr-blast-radius.ts:16` (`execute`) |
| Map | flat answer to per-symbol groups and the summary | `server/src/modules/blast/domain/blast-map.ts:82` (`mapBlast`) |
| Log | one line `blast: read prebuilt repo-intel index` with `prId, repoId, changedFiles, symbols, callers, degraded, reason, indexedSha` | `server/src/modules/blast/application/get-pr-blast-radius.ts:19` (`logger.info`) |
| DTO | camelCase map to the snake_case `BlastRadius` contract; `reason` and `indexed_sha` are left out when absent | `server/src/modules/blast/http/dto.ts:5` (`toBlastDto`) |

`pr_files` is filled by `GET /pulls/:id`, so a PR whose page was never opened has no files and the
answer is empty with `reason: 'no_data'` (see [Degraded answers](#degraded-answers)). The client waits for
the PR data before it asks: `client/src/lib/hooks/blast.ts:17` (`usePrBlastRadius`).

### Why no model and no re-parsing

The route only reads the index that `repo-intel` built earlier. The use case has no LLM port and no
AST port, and its only data ports are the PR reader and `BlastIndex`
(`server/src/modules/blast/application/ports.ts:7`, `:12`). The facade reads symbols, resolved
references, file rank and file facts from Postgres on the persistent path
(`server/src/modules/repo-intel/service.ts:311`, comment of `persistentBlast`). So a request costs a few
queries, gives the same answer for the same index, and works with no API key. The module does not
import `repo-intel`: `BlastIndex` is a port with its own types, and `composition.ts` passes the facade
in (`server/src/composition.ts:77`).

### What the mapper does

`mapBlast` turns the flat list of callers (each with `viaSymbol`) into groups:

- A call from a file that declares the same symbol name is not a caller, for every file that declares
  that name: `server/src/modules/blast/domain/blast-map.ts:94`.
- Duplicate `file:line` of one group collapse: `server/src/modules/blast/domain/blast-map.ts:100`.
- Endpoints and cron jobs of a group are the union of `factsByFile[caller.file]` of its callers. Without
  `factsByFile` (ripgrep path) they are empty: `server/src/modules/blast/domain/blast-map.ts:115`.
- A symbol with no callers is in `changed_symbols` but not in `downstream`.
- Each group has `rank`, the highest rank among its callers. `downstream` is sorted by it, highest
  first, equal ranks by symbol name: `server/src/modules/blast/domain/blast-map.ts:126`.
- `summary` is `"N changed symbols · N callers · N endpoints · N crons"`, singular for 1:
  `server/src/modules/blast/domain/blast-map.ts:73` (`formatBlastSummary`). The client counts the same four
  numbers again from the answer: `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BlastRadiusCard/helpers.ts:30`
  (`blastStats`).
- `degraded` defaults to `false`; `reason` and `indexedSha` pass through:
  `server/src/modules/blast/domain/blast-map.ts:137`.

### Limits come from the facade

The caps are not in `modules/blast` or in the client.

- **Callers per symbol:** `MAX_CALLERS_PER_SYMBOL = 20`, applied to each `viaSymbol` after sorting by
  rank (highest first), not to the whole list: `server/src/modules/repo-intel/constants.ts:30`,
  `server/src/modules/repo-intel/service.ts:383`.
- **Depth for endpoints and crons:** `BFS_DEPTH = 2`. A caller file gets its own facts plus the facts of
  the files that import it, up to two import steps up, over `getEdges`:
  `server/src/modules/repo-intel/constants.ts:49`, `server/src/modules/repo-intel/service.ts:392`. Callers
  themselves stay direct callers; only the endpoint and cron attribution walks up. A chain
  `helper -> findings.ts -> service.ts -> routes.ts` therefore gives the helper's callers the endpoint of
  `routes.ts`.
- **Cost:** `getEdges(repoId)` reads every edge of the repo on each request
  (`server/src/modules/repo-intel/service.ts:396`). Not measured.

### Degraded answers

`degraded` and `reason` tell the reader why callers may be missing. `reason` is one of
`flag_off`, `index_failed`, `index_partial`, `repo_too_large`, `no_data`
(`server/src/vendor/shared/contracts/brief.ts:42`, `BlastDegradedReason`).

| Situation | `degraded` | `reason` | Source of data |
|---|---|---|---|
| Index state `full` | `false` | none | persistent index |
| Index state `partial` | `true` | `index_partial` | persistent index, data still returned |
| `REPO_INTEL_ENABLED=false` | `true` | `flag_off` | ripgrep fallback |
| State `failed` or `degraded` | `true` | the state's own reason, else `index_failed` | ripgrep fallback |
| No index state, or no changed files | `true` | `no_data` | ripgrep fallback |

Source: `server/src/modules/repo-intel/service.ts:218` (`getBlastRadius`), `:324` (`stamp` in
`persistentBlast`). `indexed_sha` is the index's `lastIndexedSha`, set on the persistent path only
(`server/src/modules/repo-intel/service.ts:328`). The client links callers at that sha, and at the PR head
only when there is none: `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BlastRadiusCard/helpers.ts:48`
(`linkSha`).

### The ripgrep fallback

When the flag is off, the index is missing, failed, or the file list is empty, the facade scans the clone
through `container.codeIndex` instead (`server/src/modules/repo-intel/service.ts:240`):

- it needs a repo with a clone path; without one the answer is empty and `degraded`;
- changed symbols are those declared in the changed files; references come from the code index and the
  declaring file is skipped (`:277`);
- `rank` is `0` for every caller (`:287`), so the order is not by importance;
- endpoints are read from the caller files' content and appear only in the flat `impactedEndpoints`, not in
  `factsByFile`, so the per-symbol `endpoints_affected` and `crons_affected` stay empty;
- the answer has no `indexed_sha`.

## Prior PRs: `GET /pulls/:id/history`

Merged PRs that touched the same files as this PR, on the PR's base branch. Read from GitHub, read only,
no model. It is a separate route so that a GitHub failure cannot break blast: `GET /pulls/:id/blast` never
calls GitHub (checked by `server/test/prior-pulls.it.test.ts:217`).

```mermaid
flowchart LR
  R["routes.ts<br/>/pulls/:id/history"] --> U["GetPrPriorPulls"]
  U -->|"load(workspaceId, prId)"| P["DrizzlePullHistoryContextReader"]
  U -->|"selectHistoryPaths"| D["domain/prior-pulls.ts"]
  U -->|"list(repo, base, paths, perFile), once"| S["GithubPriorPullsSource"]
  S -->|"listPullsTouchingFiles"| G["GitHubClient port"]
  G -->|"one GraphQL query"| GH["GitHub"]
  U -->|"mergePriorPulls"| D
  U --> DTO["toPrHistoryDto"]
```

Legend: rectangles are code units; arrows are calls, labelled with the call.

- **Context.** The PR joined to its repo, both scoped by `workspaceId`, plus `pr_files` paths in path order:
  `server/src/modules/blast/infrastructure/drizzle-pull-history-context.reader.ts:10` (`load`), join at `:20`.
- **Limits** are in the domain: `MAX_HISTORY_FILES = 20`, `COMMITS_PER_FILE = 10`, `MAX_PRIOR_PRS = 10`
  (`server/src/modules/blast/domain/prior-pulls.ts:3`). The first 20 paths in alphabetical order are asked
  (`:21`, `selectHistoryPaths`).
- **No files:** the use case returns `[]` and does not call GitHub
  (`server/src/modules/blast/application/get-pr-prior-pulls.ts:17`).
- **One source call** per request, with `ref = base` and `perFile = COMMITS_PER_FILE`, then one log line
  `blast: prior PRs read from GitHub` with ids and counts only, no titles
  (`server/src/modules/blast/application/get-pr-prior-pulls.ts:19`).
- **One GraphQL request.** The port method `GitHubClient.listPullsTouchingFiles` sends one `query`
  (never a mutation): per path an alias `fN: history(path: $pN, first: $n)` with
  `associatedPullRequests(first: 3)`. Paths, branch and names are GraphQL variables, never text of the query:
  `server/src/adapters/github/path-history-query.ts:15` (`buildPathHistoryQuery`);
  `server/src/adapters/github/octokit.ts:369` (`listPullsTouchingFiles`, ref `refs/heads/<base>`, wrapped in
  `withRetry` and `withTimeout`, empty `paths` gives `[]`). The builder returns `n` among its variables;
  the Octokit method adds `owner`, `name` and `ref`. `parsePathHistory` lays the aliases back onto the
  paths; a missing branch gives no history; a missing author becomes `'unknown'`
  (`server/src/adapters/github/path-history-query.ts:49`). The builder file has no imports so that
  `adapters/mocks.ts` can use the same shape. Port: `server/src/vendor/shared/adapters.ts:143`
  (`FilePullHistory`), `:175`, mirrored in `client/src/vendor/shared/adapters.ts:123`.
- **Merge rules** (`server/src/modules/blast/domain/prior-pulls.ts:31`, `mergePriorPulls`): PRs without
  `merged_at` and the current PR number are dropped; one PR found through several files is one item with the
  sorted union of paths in `files_overlap`; order is most shared files, then newest `merged_at`, then highest
  number; at most 10. `notes` is always `''` (`server/src/modules/blast/http/dto.ts:23`).
- **Why GraphQL.** One request covers all files, where REST needs a call per file plus one per commit. Not
  the local DB: `pull_requests` has no `merged_at` and `pr_files` exists only for PRs whose page was opened.
  Not the clone: clones are shallow and the PR number would have to be guessed from commit text.

### Errors

| Case | Response | Where |
|---|---|---|
| Unknown id, or PR of another workspace | 404 `not_found` | `server/src/modules/blast/application/get-pr-prior-pulls.ts:14` |
| `:id` is not a uuid | 422 `validation_error` | `server/src/http/error-status.ts:10` |
| No GitHub token (`ConfigError` from the client factory) | 400 `github_unavailable` | `server/src/modules/blast/infrastructure/github-prior-pulls.source.ts:23` |
| Any other GitHub or network failure | 502 `external_service_error`, message `GitHub PR history is unavailable`; the original text is dropped | `server/src/modules/blast/infrastructure/github-prior-pulls.source.ts:26`, `:35` |

Status mapping: `server/src/http/error-status.ts:9`, `:14`, `:19`. Retry covers 429, 5xx and network
errors, not a 403 rate limit (per the plan; `platform/resilience.ts` was not re-read here, **unverified**).
A fine-grained token needs read access to pull requests and contents; if it lacks it the route answers 502
(plan assumption, **unverified** against a live token).

### Composition and tests

`createBlastModule({ db, repoIntel, github, logger })` builds both use cases; `composition.ts` passes
`repoIntel.facade` and `() => container.github()` and registers `blast.routes` after the repo-intel routes:
`server/src/modules/blast/index.ts:17`, `server/src/composition.ts:77`, `:105`. A test that replaces
`overrides.repoIntel` replaces the facade of blast too (`server/src/composition.ts:29`). In tests GitHub is
`MockGitHubClient`: it records each call in `reads` and answers from `history[path]`
(`server/src/adapters/mocks.ts:268`). Suites: [`../../TESTING.md`](../../TESTING.md).

## Pitfalls

- An empty `pr_files` is normal for a PR whose page was not opened yet; both routes answer empty, not 404.
- `viaSymbol` is a name only: the same name declared in two changed files is one group.
- In the ripgrep fallback the links may not match the PR head, and per-symbol endpoints are empty even
  though the flat endpoint list is not.
