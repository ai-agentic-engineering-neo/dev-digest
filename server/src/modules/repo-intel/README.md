# `repo-intel` — the codebase indexer

`repo-intel` reads a cloned repository **once on clone** (and incrementally on
fetch, keyed by file content hash) and turns it into queryable facts: symbols,
the import graph, a PageRank-based file importance score, and a compact **repo
map** (the project skeleton). On a review it is only **read** — the index is
already computed, so adding context to a prompt costs no analysis at request time.

This is **starter infrastructure**: it works from day 1 (the **Indexed** badge),
but you don't write it. Later milestones build features _on top_ of its facade —
Blast Radius (L04), Conventions samples (L02), Onboarding reading-path (L05),
the Phantom-API gate (L06) — by calling `repoIntel.*`, not by re-indexing.

## Pipeline

```mermaid
flowchart LR
  CLONE["git clone / fetch"] --> WALK["walk.ts<br/>discover source files"]
  WALK --> AST["ast-grep adapter<br/>symbols + references"]
  AST --> EDGES["import graph<br/>(dependency-cruiser)"]
  EDGES --> RANK["rank.ts<br/>PageRank + git hotness → file rank"]
  RANK --> MAP["repo-map.ts<br/>compact repo skeleton (cached)"]
  AST --> DB[("Postgres<br/>symbols · references · file_edges · file_rank · repo_map_cache")]
  EDGES --> DB
  RANK --> DB
  MAP --> DB
```

Full vs incremental indexing lives in `pipeline/{full,incremental}.ts`; an
unindexed or partially-indexed repo degrades gracefully (the facade returns empty
results rather than throwing).

## Facade (`repoIntel.*`)

Everything downstream reads through one facade (`service.ts`) so consumers never
touch the pipeline internals:

- `getRepoMap(repoId)` → the cached repo skeleton (fed into the **review prompt**).
- `getFileRank(repoId, files)` → importance percentile per changed file.
- `getCallerSignatures(repoId, files, limit)` → callers of changed symbols.
- `getBlastRadius(repoId, files)` → impacted symbols / callers (read by `modules/blast`, see [Blast radius](#blast-radius-getblastradius)).
- `getUnresolvedReferences(repoId, …)` → phantom-symbol detection (used by L06).
- `getConventionSamples(repoId)` → top-ranked files for convention extraction (L02).

In the starter, only `getRepoMap` / `getFileRank` / `getCallerSignatures` are
wired — into `modules/reviews/run-executor.ts`, which adds the repo map and a
high-blast-radius note to the prompt. Toggled by `REPO_INTEL_ENABLED` (global)
and a per-agent `repo_intel` flag.

## Blast radius (`getBlastRadius`)

`getBlastRadius(repoId, changedFiles)` in `service.ts` is served **only from the
persistent index** (`symbols`, resolved `references`, `file_rank`, `file_facts`).
It never reads the clone, has no ripgrep fallback, and never throws. The result
carries `degraded`, a `reason` and `indexedSha` (the commit the data was read at).
ADR: [../../../docs/adr/0003-blast-radius-persistent-index-bfs.md](../../../docs/adr/0003-blast-radius-persistent-index-bfs.md).

| `reason` | When |
|---|---|
| `flag_off` | `REPO_INTEL_ENABLED` is false |
| `no_data` | no changed files, no index row, or the index read failed |
| `index_failed` | index status `failed` (when the row has no degraded reason) |
| the row's `degradedReason` | index status `degraded` or `failed` with a recorded reason (empty result) |
| `index_partial` | index status `partial`: data is still returned, marked degraded |

(`repo_too_large` exists in the shared enum, but the facade never sets it.)

**Walk.** `persistentBlast` starts from the symbols declared in the changed files
(the `Class.method` duplicates are skipped) and walks callers breadth-first up to
`BFS_DEPTH` (2, in `constants.ts`). Only references whose `decl_file` is resolved
count, so precision wins over recall. Rules:

- Each caller carries `depth` (1 = calls the changed symbol, 2 = calls a depth-1
  caller) and `via` (the symbol it calls).
- A visited set per changed symbol removes cycles and duplicates; the first
  (shallowest) hit wins.
- The file that declares the symbol is dropped at every hop.
- Only exported callers with a real enclosing symbol name are expanded to the
  next depth.
- Per hop: one `getResolvedCallers` and one `getSymbolRows`. The whole call is at
  most 3 + 2·`BFS_DEPTH` index queries (`tryGetIndexState`, root `getSymbolRows`,
  the hops, one `getFileFacts`).
- `capCallersPerSymbol` keeps at most `MAX_CALLERS_PER_SYMBOL` (20) callers **per
  changed symbol across all depths**, direct callers first, then by rank.
- Endpoints and crons (`factsByFile`, `impactedEndpoints`) cover the caller files
  of every depth.

## Incremental indexing: deleted files and Resync

- A file in the git diff that no longer exists in the clone is **not** a parse
  failure. `runIncremental` (`pipeline/incremental.ts`) skips it without counting
  it as skipped or degraded, and its old rows are still removed. It no longer turns
  the index `partial`.
- An incomplete index (`partial`, `degraded`, `failed`) is rebuilt in full only
  when `runIncremental` gets `{ healIncomplete: true }`. Only `resyncRepo` passes
  it, so a manual **Resync** heals the index even on an unchanged SHA. `refreshIndex`
  does not pass it: Refresh stays cheap and does not start a second full pass next
  to the clone-then-index job, so a non-full index stays non-full there.

## Routes

- `GET /repos/:id/index-state` — index status (drives the **Indexed** badge).
- `POST /repos/:id/resync` — enqueue a re-index (heals an incomplete index).
