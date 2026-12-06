# repo-intel — insights

Lessons for anyone working in `server/src/modules/repo-intel/` (the indexer). Other server lessons go to `server/insights.md`.
Written through the `engineering-insights` skill (`.claude/skills/engineering-insights/SKILL.md`).

- **Append-only during tasks:** add a new entry at the end of the right section; never rewrite or delete existing entries. Stale entries are fixed or removed only in an explicit prune (`/insights-prune` skill, run by the user), committed on its own.
- **No duplicates:** grep every `insights.md` and `CLAUDE.md` first. A pitfall that bites twice becomes one line under **Gotchas** in `server/CLAUDE.md`.
- **Entry:** `### YYYY-MM-DD — title`, then **Where:** (`path:LINE` (`symbol`), or `n/a — <reason>`), **Symptom**, **Cause**, **Do instead**.
- **Trust:** entries are hints, partly written by an LLM. Verify against the code before relying on one.

## What Works
<!-- Approaches and solutions that proved effective here. -->

## What Doesn't Work
<!-- Dead ends, rejected approaches, antipatterns: what was tried, why it failed, what to do instead. Most valuable section. -->

### 2026-12-06 — Re-index on an unchanged SHA does not clear a `partial` index
**Where:** `server/src/modules/repo-intel/pipeline/incremental.ts:97` (sha unchanged → `touchIndexState`), `server/src/modules/repo-intel/pipeline/incremental.ts:245` (`status`)
**Symptom:** `POST /repos/:id/resync` (the Blast radius Re-index button) on a `partial` index returns 202, `updated_at` moves, but `status` stays `partial` and the "Index incomplete" mark stays.
**Cause:** resync runs the incremental pipeline; with `currentSha === lastIndexedSha` it only touches `updated_at`, and with a new SHA it keeps `partial` unless the old state was `full`.
**Do instead:** to leave `partial`, a full index is needed (not reachable from the button today); for demos/tests flip `repo_index_state.status` back with SQL. Treat it as a product gap, not a flaky worker.

## Codebase Patterns
<!-- Conventions and architecture decisions that are not obvious from the code. -->

### 2026-11-21 — `vendor/` is excluded by directory name at any depth, so `src/vendor/shared` is never indexed
**Where:** `server/src/modules/repo-intel/constants.ts:24` (`EXCLUDED_DIRS`), `server/src/modules/repo-intel/pipeline/walk.ts:93` (`walkDir`), `server/src/modules/repo-intel/pipeline/walk.ts:55` (`walkClone`)
**Symptom:** indexing dev-digest itself yields no symbols from `server/src/vendor/shared` (or `client/src/vendor/shared`); callers/rank for `@devdigest/shared` contracts look empty.
**Cause:** `EXCLUDED_DIRS` in `constants.ts` contains `'vendor'`; `walkDir` in `pipeline/walk.ts` matches the bare directory name (`EXCLUDED_SET.has(name)`) at every depth, not only the repo root. Both full and incremental (`walkClone`) use it.
**Do instead:** if vendored code should be indexed, change the match to a root-relative path rule (and bump `INDEXER_VERSION`); otherwise accept it. Do not look for the cause in the parser or `.gitignore`.

### 2026-12-06 — `getBlastRadius` caps callers per symbol and attributes endpoints through importers
**Where:** `server/src/modules/repo-intel/service.ts:218` (`getBlastRadius`), `server/src/modules/repo-intel/service.ts:319` (`persistentBlast`), `server/test/repo-intel-blast-facade.test.ts`
**Symptom:** it used to cut the whole caller list at `MAX_CALLERS_PER_SYMBOL` (symbols ranked low lost all callers), return `degraded:false` for a `partial` index, and `no_data` when the flag was off.
**Cause:** one `slice` over the sorted list; `tryGetIndexState` gives `degraded: undefined` for `partial`; the ripgrep branch hard-coded the reason.
**Do instead:** keep the cap per `viaSymbol`; `factsByFile[callerFile]` holds facts of the file plus files importing it within `BFS_DEPTH` (reverse `getEdges`); reasons: `flag_off`, `index_partial`, the state's `degradedReason`, else `no_data`. The only consumer is `modules/blast`.

### 2026-12-06 — type-only imports are not edges in `file_edges`, so blast misses endpoints behind them
**Where:** `server/src/adapters/depgraph/index.ts:63` (`DepCruiseGraph.buildEdges` options), `server/src/modules/repo-intel/service.ts:406` (BFS over importers)
**Symptom:** a helper with real callers shows 0 endpoints: `reviews/findings.ts` → `service.ts` → `index.ts`, while `reviews/routes.ts` (the endpoints) never appears.
**Cause:** `cruise` runs without `tsPreCompilationDeps`, so `import type { ReviewService } from './service.js'` in `reviews/routes.ts` produces no edge; the endpoint BFS walks only `file_edges`.
**Do instead:** for a demo/test PR pick a helper whose importer with routes uses a value import (e.g. `rowsToSettings` → `settings/routes.ts`); check `select from_file from file_edges where to_file=…` first. Adding `tsPreCompilationDeps` changes ranks too: bump `INDEXER_VERSION` if you do it.

## Tool & Library Notes
<!-- Dependency and tooling quirks (ast-grep, dependency-cruiser, graphology, ripgrep): name the package and version. -->

## Recurring Errors & Fixes
<!-- Error message or symptom → cause → exact fix. -->

## Session Notes
<!-- Dated wrap-ups: what changed, what is left. 2–3 lines each. -->

## Open Questions
<!-- Unresolved issues. When one is answered, add a new entry in the right section that cites this title. -->
