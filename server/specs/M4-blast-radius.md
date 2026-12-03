# M4 — Blast Radius

Status: draft

## Goal
A reviewer sees the diff but not what else in the repository the change can hit.
Blast Radius answers "what else can this diff affect?": the symbols declared in the
changed files, who imports or calls them (file:line), and which HTTP endpoints and
crons depend on that code. The data is already computed by repo-intel when the repo
is indexed; this feature only reads it. It never parses the repository again and
never calls a model.

## Scope
- New module `src/modules/blast/` (`types`, `constants`, `helpers`, `ports`,
  `service`, `routes`), wired as `container.blast`, registered in `modules/index.ts`.
- `GET /pulls/:id/blast`: takes the PR's persisted changed files, calls
  `repoIntel.getBlastRadius(repoId, files)` exactly once and maps the flat
  `BlastResult` into `BlastRadiusResponse`:
  - callers grouped by `viaSymbol` (the changed symbol they reach) into `downstream`,
    each keeping its `depth` (1 = direct, 2 = caller of a caller) and `via`;
  - a caller in the file that declares the symbol is dropped;
  - each group capped at `max_callers_per_symbol` (repo-intel `MAX_CALLERS_PER_SYMBOL`,
    injected, never a literal);
  - endpoints / crons per group from `factsByFile` of the group's caller files at
    every depth;
  - groups ordered by rank (max caller file_rank), then caller count, then name;
  - `stats` and a `summary` string built from numbers (no model);
  - `degraded` + `reason` passed through from the facade; `ref` = indexed commit.
  - One `info` log line per request: source `repo-intel-index`, file / symbol /
    caller counts, degraded, reason.
- repo-intel facade `getBlastRadius` (owner change): serves only the persistent index;
  reasons `flag_off` (repo-intel disabled), `no_data` (no index row / unreadable),
  `index_failed` / the row's degraded reason (failed / degraded index),
  `index_partial` (partial index — data still returned); walks callers breadth-first
  up to `BFS_DEPTH` (2) over resolved references only (cycle-safe, deduped, the
  declaring file excluded at every hop, at most two index queries per hop); caps
  callers per symbol across all depths (direct callers first);
  returns `indexedSha`; never reads the clone, never throws.
- `GET /pulls/:id/history`: merged PRs that touched the PR's changed files (top 20
  files by churn, 10 commits per file) on the PR's base branch, via the new
  `GitHubClient.listMergedPullsTouching` port (Octokit GraphQL + mock). Excludes the
  PR itself, groups by PR, sorts by overlap then merge date, at most 10. `notes` is
  empty (no model). Rate limit 30/min. Related: `client/specs/M4-blast-radius.md`,
  `mcp/specs/M4-devdigest-mcp.md`.

## Contracts
- `@devdigest/shared` `contracts/review-api.ts` (both copies): `BlastDegradedReason`,
  `BlastStats`, `BlastFileFacts`, `BlastCallerHop`, `BlastDownstream`, `BlastRadiusResponse`
  (extends `BlastRadius`), `PriorPrsResponse` (= `PrHistory`).
- `@devdigest/shared` `adapters.ts` (both copies): `PrFileTouch`,
  `GitHubClient.listMergedPullsTouching(repo, branch, paths, perPath)`.
- `GET /pulls/:id/blast` → `BlastRadiusResponse`; 404 outside the workspace; 422 non-uuid.
- `GET /pulls/:id/history` → `PriorPrsResponse`; 400 `github_unavailable` without a
  token; 502 on GitHub failure.
- No DB tables, no migrations.

## Acceptance criteria
- [ ] The flat → grouped mapping (grouping, depth / via, self-file exclusion, per-symbol cap,
      endpoints/crons attribution, rank order, stats, summary, degraded/reason) is
      covered by a unit test.
- [ ] `GET /pulls/:id/blast` validates against `BlastRadiusResponse` and `BlastRadius`,
      calls `getBlastRadius` once, and is workspace-scoped.
- [ ] The facade reports `flag_off`, `no_data`, `index_failed` and `index_partial`
      correctly, caps callers per symbol, never reads the clone, and walks to depth
      `BFS_DEPTH` without revisiting a caller (cycles) or listing the declaring file.
- [ ] Against a real Postgres index the breadth-first walk returns depth-2 callers
      with `via`, stops at `BFS_DEPTH`, survives an import cycle, and attributes
      endpoints of depth-2 caller files.
- [ ] The blast path has no LLM dependency; the request log shows the index read.
- [ ] `GET /pulls/:id/history` returns grouped prior PRs from the GitHub port,
      excludes the current PR, and fails with `github_unavailable` without a token.
- [ ] The 30/min cap on `/pulls/:id/history` is tested with rate limiting on.
- [ ] Tests are hermetic (mock GitHub client, injected repo-intel facade).

## Out of scope
- Traversal deeper than `BFS_DEPTH`, or through unresolved (NULL `decl_file`) references.
- An LLM-written summary or notes for prior PRs.
- Recomputing the index on request (Resync stays `POST /repos/:id/resync`).
