# repo-intel — insights

What the code of this module does not show: lasting facts about it, and the
lessons of past work sessions. Read it before working here. It is the one place
for this knowledge: the `engineering-insights` skill appends to it, and people
edit it.

- **Key Facts** is curated. Edit or remove an entry when it stops being true.
  Format: `### YYYY-MM-DD — short title`, then **What happened**, **Why** and
  **Rule**.
- Every other section is append-only. Add entries, never rewrite or delete
  them; correct one by appending a new dated entry that names it. Format:
  `- YYYY-MM-DD — <specific lesson and the action to take>. Evidence: path:line`

## Key Facts

<!-- Lasting facts about the module, promoted from the sections below. -->

## What Works

<!-- Approaches and solutions that worked here. -->
- 2026-12-05 — The index can be many commits behind (`lastIndexedSha` in `GET /repos/:id/index-state`); `POST /repos/:id/resync` fetched origin and reindexed DanZhul/dev-digest (578 files) in ~3 s. Resync before trusting caller line numbers against a PR head. Evidence: server/src/modules/repo-intel/routes.ts:40

## What Doesn't Work

<!-- Dead ends and antipatterns. The most valuable section; do not skip it. -->

## Codebase Patterns

<!-- Conventions and structure that are not obvious from one file. -->
- 2026-12-05 — `MAX_CALLERS_PER_SYMBOL` (20) caps the total caller list of `getBlastRadius`, not each symbol's, and `BFS_DEPTH` is not used by it (only `getCriticalPaths`); consumers must not promise "20 per symbol". The blast module sends `caller_limit` only when exactly the cap came back. Evidence: server/src/modules/repo-intel/service.ts:420

## Tool & Library Notes

<!-- Quirks of dependencies and tooling. -->
- 2026-12-05 — `file_facts.endpoints` is extracted from test files too (`app.inject({ url })` calls), so a blast map over test helpers lists `GET /agents/${agentId}/versions`-style "endpoints" with template placeholders. Expect that in demos; filtering would be a facade/indexer change. Evidence: server/src/adapters/codeindex/extract.ts

## Decisions

<!-- A decision and the reason for it. -->

## Recurring Errors & Fixes

<!-- An error seen more than once, with its fix. -->

## Session Notes

<!-- One dated line per work session. -->
- 2026-12-05 — First consumer of `getBlastRadius` (modules/blast, M4); facade untouched.

## Open Questions

<!-- What is still unresolved. -->
