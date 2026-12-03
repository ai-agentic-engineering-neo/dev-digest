# ADR 0003: Blast radius: persistent index only, breadth-first to BFS_DEPTH

**Status:** accepted · **Date:** 2026-12-03 · **Scope:** `server/` (`src/modules/blast/`, `src/modules/repo-intel/`)

## Context

Blast radius (`GET /pulls/:id/blast`) shows the symbols a PR changes, who calls them (`file:line`), and the endpoints and crons behind them. The requirement is that it only reads the finished repo-intel index: no re-parsing and no model.

Before this change, `RepoIntelService.getBlastRadius` had two paths. When the persistent index could not answer, it fell back to ripgrep over the clone (`readClone`, `extractEndpoints`). The persistent path read one hop of resolved references, capped callers across all symbols together, and reported a `partial` index as not degraded. Two incremental-indexer faults also made the index look unhealthy: files deleted between two SHAs were counted as parse failures (so the index became `partial`), and `partial` was sticky, because an incremental pass keeps `full` only when the previous state was `full`.

## Decision

1. **Persistent index only (OQ-1).** The ripgrep/clone fallback is removed. `getBlastRadius` reads `symbols`, resolved `references`, `file_rank` and `file_facts`, and never touches the clone or throws. A missing or unusable index returns an empty result with a `reason`: `flag_off`, `no_data`, `index_failed` (or the row's degraded reason), and `index_partial` (data still returned). The UI and MCP show the reason and a Resync hint instead of a "best-effort" guess.
2. **Breadth-first to `BFS_DEPTH` (OQ-2).** Callers of callers are found up to `BFS_DEPTH` (2, from `repo-intel/constants.ts`, never a literal), over resolved `decl_file` references only. A visited set per changed symbol removes cycles and duplicates. The declaring file is dropped at every hop. Only exported callers with a real enclosing symbol name are expanded. Each hop costs two queries, so a request makes at most 3 + 2·`BFS_DEPTH` index queries.
3. **Cap per symbol across depths.** `capCallersPerSymbol` keeps `MAX_CALLERS_PER_SYMBOL` (20) callers per changed symbol over all depths together, direct callers first. This bounds the frontier of the next hop.
4. **Incremental fixes (plan step 14).** A file deleted in the diff is not a parse failure. A non-`full` index is rebuilt in full only when `runIncremental` gets `healIncomplete: true`, which only `resyncRepo` passes. The first version of the fix healed in every incremental run, so a manual Refresh of a non-full repo started a second full pass beside the clone-then-index job (both call `deleteAllForRepo` then insert); the flag removes that race.

## Considered options

- **Keep the ripgrep fallback.** Rejected: it re-parses the clone at request time, which the requirement forbids, and it gave a different answer from the index for the same PR.
- **Direct callers only (depth 1).** Rejected: it hides the impact through a helper that other code wraps. The extra depth is bounded by the cap and the query limit.
- **Heal incomplete indexes on every incremental run.** Rejected: it races the full pass that Refresh already runs.

## Consequences

- An unindexed repo gives an empty map with `degraded: true` and a reason. It does not give a partial guess. Index the repo or press Resync to fill it.
- Indirect callers appear only through exported symbols with a resolved `decl_file`, so recall is lower than precision (as at depth 1). Rows come from the index at `lastIndexedSha`, not the PR head, and symbols added by the PR are missing.
- Endpoints appear only when the caller file is imported from a `routes.ts` file. Route files reach services through `container.*`, so a service helper shows callers but 0 endpoints.
- The only consumers of `getBlastRadius` are `modules/blast` and its tests; the deleted fallback has no other users.
- `Refresh` no longer heals a `partial` index. Use `POST /repos/:id/resync`.
- Tests: `test/repo-intel-facade-blast.test.ts`, `test/repo-intel-blast-bfs.it.test.ts` (real Postgres: depth 2, cycle, cap, `index_partial`), `test/indexer-incremental-heal.test.ts`.
