# M4 — Blast Radius (server)

Status: draft

## Problem

A reviewer sees a PR's diff but not what else it can break. `repo-intel`
already computes this from the index built at clone time
(`repoIntel.getBlastRadius(repoId, changedFiles)`), but no route exposes it, so
neither the PR page nor the `devdigest_get_blast_radius` MCP tool can show it.

## Goals

- `GET /pulls/:id/blast` returns the shared `BlastRadius` contract for a PR:
  its changed symbols, and per symbol the callers, HTTP endpoints and crons the
  change can reach.
- The route reads the index through the `repoIntel` facade exactly once per
  request. It makes no LLM call, no GitHub call, starts no index or AST job and
  does not re-parse the clone on the persistent path.
- A degraded index (no clone, not indexed, flag off) or a PR whose files are
  not stored yet is reported as `degraded: true` with a `reason`, never as a
  silent empty map.
- (P3) `GET /pulls/:id/prior` returns up to 5 earlier PRs that touched the same
  files, from GitHub, as a separate route so GitHub latency or failure never
  blocks the blast map.

## Non-goals

- No change to the `repo-intel` facade, its constants or `pipeline/**`. Its
  quirks are documented, not fixed (see Behaviour → Facade facts).
- No table, no migration, no cache of the blast map.
- No LLM summary of the impact; `summary` is a deterministic count string.
- No blast data in the review prompt (the review executor already adds its own
  repo-intel context).
- No `PrBrief` composition; `BlastRadius` stays usable inside `PrBrief` because
  every new field is optional.

## Behaviour

### `GET /pulls/:id/blast`

1. Validate `:id` as a uuid (`IdParams`); a malformed id answers 422.
2. Load the PR inside the caller's workspace; unknown or outside it → 404
   `not_found` ("Pull request not found").
3. Read the PR's stored files (`pr_files`). These are written by
   `GET /pulls/:id` (PR detail). If none are stored, answer 200 with
   `{ changed_symbols: [], downstream: [], summary: "0 symbols · 0 callers · 0 endpoints · 0 crons", degraded: true, reason: "no_data" }`
   and do not call the facade.
4. Otherwise call `repoIntel.getBlastRadius(pr.repoId, paths)` once and map its
   flat `BlastResult` into `BlastRadius`:
   - `changed_symbols`: the facade's `changedSymbols` (`{ name, file, kind }`).
   - `downstream`: one entry per changed symbol name. Callers are grouped by
     `viaSymbol`; each becomes `{ name: <caller's enclosing symbol>, file, line }`,
     the same `file:line` kept once per group.
   - A caller whose `file` is a file that declares that symbol (from
     `changedSymbols`) is dropped: a symbol's own file is not downstream.
   - `endpoints_affected` / `crons_affected`: the deduplicated union of
     `factsByFile[caller.file].endpoints` / `.crons` over the group's callers,
     sorted ascending. Endpoints and crons never mix.
   - Groups are ordered by their highest caller `rank` (descending), ties by
     symbol name (ascending). Changed symbols with no remaining callers are
     appended after them, in name order, with empty arrays.
   - `summary`: `"<S> symbols · <C> callers · <E> endpoints · <K> crons"`,
     where S = number of `changed_symbols`, C = unique caller `file:line`
     pairs across all groups, E and K = unique endpoints and crons across all
     groups.
   - `degraded` and `reason` are passed through from the facade.
   - `caller_limit` is set to `MAX_CALLERS_PER_SYMBOL` (20) only when the
     facade returned that many callers, i.e. the list may be cut. The client
     never hardcodes 20.
5. A repo that is indexed but whose changed files declare no symbols (e.g. a
   docs-only PR) answers `degraded: false` with empty `downstream`.

### Facade facts (documented, not changed)

- `MAX_CALLERS_PER_SYMBOL` caps the **total** number of callers of a request
  at 20 (`repo-intel/service.ts:420`), not 20 per symbol.
- `BFS_DEPTH` is not used by `getBlastRadius`: callers are direct only.
- The fallback path (flag off, no index, index failed) always returns
  `degraded: true, reason: "no_data"` without `factsByFile`, so the map has no
  per-symbol endpoints and no crons there. Its flat `impactedEndpoints` is not
  attributed to any symbol and is not shown.

### `GET /pulls/:id/prior` (P3)

1. `IdParams`; 404 for an unknown PR.
2. Read the PR's stored files; none → `{ items: [] }` with no GitHub call.
3. Resolve the repo (`owner/name`) and call
   `github.listPullsTouchingFiles(repo, files, { excludeNumber: pr.number, limit: 5 })`.
   The adapter lists commits for at most the first 5 changed files
   (`GET /repos/{o}/{r}/commits?path=<file>&per_page=10`), maps each commit to
   its PRs (`GET /repos/{o}/{r}/commits/{sha}/pulls`), dedupes by PR number,
   drops the current PR, sorts by `merged_at` descending (unmerged last), keeps
   5, and lists per PR the changed files it overlaps (`files`).
4. No `GITHUB_TOKEN` → 409 `not_configured`. Another GitHub failure → 502
   `external_service_error`. The blast route is unaffected by either.

## Changes

- Module: `src/modules/blast/` (new) — `domain.ts` (`mapBlastResult`,
  `emptyBlast`), `ports.ts` (`BlastPulls`, `BlastIntel`, `BlastRepos`,
  `PriorPrSource`), `service.ts` (`BlastService.forPull`, `.priorFor`),
  `routes.ts`, `index.ts`. No repository: `container.pullStore`,
  `container.repoStore`, `container.repoIntel` and `container.github()` satisfy
  the ports (smart-diff precedent). Registered in `src/modules/index.ts`.
- Routes:
  - `GET /pulls/:id/blast` — params `IdParams`, response `200: BlastRadius`.
  - `GET /pulls/:id/prior` (P3) — params `IdParams`, response
    `200: PriorPrsResponse`.
- Tables: none (reads `pull_requests`, `pr_files` through `PullsRepository`,
  and the repo-intel tables through the facade).
- Contracts (`contracts/brief.ts`, both copies):
  - `BlastDegradedReason = enum(flag_off | index_failed | index_partial | repo_too_large | no_data)`.
  - `BlastRadius` gains `degraded?: boolean`, `reason?: BlastDegradedReason`,
    `caller_limit?: number` (int, positive).
  - New `PriorEntry { number, title, author, merged_at: string | null, url, files: string[] }`
    and `PriorPrsResponse { items: PriorEntry[] }`.
- Adapters (P3): `GitHubClient.listPullsTouchingFiles(repo, files, { excludeNumber, limit })`
  in `src/vendor/shared/adapters.ts` (both copies), implemented in
  `adapters/github/octokit.ts` and `MockGitHubClient` (`adapters/mocks.ts`).
- Env vars: none.
- Prompt slot fed to `reviewer-core`: none.

## Acceptance criteria

- [ ] `GET /pulls/:id/blast` on an indexed PR answers 200 with a body that
      parses as `BlastRadius`; callers are grouped under the symbol they reach,
      each with `file` and `line`; endpoints and crons are listed per symbol.
- [ ] A caller in the changed symbol's own declaring file is not listed.
- [ ] Groups are ordered by highest caller rank; changed symbols without
      callers come last with empty arrays.
- [ ] `summary` reads `"N symbols · N callers · N endpoints · N crons"` with
      counts that match the body.
- [ ] A PR with no stored files answers `degraded: true, reason: "no_data"`
      and the facade is not called.
- [ ] A degraded facade result keeps `degraded` and `reason` in the response.
- [ ] `caller_limit` is present only when the facade returned
      `MAX_CALLERS_PER_SYMBOL` callers.
- [ ] Unknown PR → 404; malformed id → 422.
- [ ] The facade is called exactly once per request with the PR's paths; the
      request makes no LLM and no GitHub call.
- [ ] (P3) `GET /pulls/:id/prior` returns at most 5 earlier PRs that touched
      the PR's files, newest merge first, without the PR itself; no files →
      `{ items: [] }` without a GitHub call.
- [ ] `pnpm typecheck`, `pnpm deps:validate` and the unit and integration
      lanes pass.

## Tests

| Criterion | Test |
|---|---|
| grouping, file:line dedup, self-file drop, endpoint/cron split and dedup, rank order, symbols without callers, summary counts, degraded pass-through, `caller_limit` rule, empty input | `test/blast-domain.test.ts` (unit, no doubles) |
| 404, no files → degraded without facade call, facade called once with the PR's paths | `test/blast-service.test.ts` (unit, in-memory ports) |
| (P3) prior: no files → no GitHub call; current PR excluded; limit passed | `test/blast-service.test.ts` |
| (P3) adapter: commits → PRs, dedup, exclude, sort, limit, overlap files | `test/adapters.test.ts` (stubbed Octokit) |
| route 200 validates, 404, 422, zero LLM/GitHub calls | `test/blast.it.test.ts` (Testcontainers, `overrides.repoIntel` fake) |
| contract parses with and without the new fields; `PriorPrsResponse` parses | `test/contracts.test.ts` |

See [`TESTING.md`](../../TESTING.md).

## Related specs

- [client/specs/M4-blast-radius.md](../../client/specs/M4-blast-radius.md) — the Blast radius block on the PR Overview tab.
- [mcp-server/specs/M4-blast-radius.md](../../mcp-server/specs/M4-blast-radius.md) — `devdigest_get_blast_radius` over this route.
- Plan: [docs/plans/m4-blast-radius.md](../../docs/plans/m4-blast-radius.md).

## Open questions

- `caller_limit` is sent only when the cap was hit; if the UI should always
  show the cap, send it always (one-line change in `mapBlastResult`).
- The facade groups callers by symbol **name**; two changed symbols with the
  same name in different files share one `downstream` entry.
