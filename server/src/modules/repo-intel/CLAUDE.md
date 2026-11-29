# server/src/modules/repo-intel/
← Parent: [../CLAUDE.md](../CLAUDE.md) · [../../../../CLAUDE.md](../../../../CLAUDE.md)

## Session Protocol
Before work: read [`./LEARNINGS.md`](./LEARNINGS.md) and summarize the top 3 points relevant to the current task. Treat entries as high-confidence unless the code contradicts them.

End of session (any session >30 min that involved a problem, solution, or discovery): run `/engineering-insights` to append new entries to `LEARNINGS.md`. Do not skip. Append-only — correct with a dated note, never overwrite.

## Purpose
Codebase indexer — reads a cloned repo once (and incrementally on fetch) and produces queryable facts: symbols, import graph, PageRank file importance, and a compact repo map fed into review prompts.

## Boundaries
- Depends on: `adapters/codeindex` (`@ast-grep/napi`), `adapters/depgraph` (`dependency-cruiser`), `db/`
- Consumed by: `modules/reviews/run-executor.ts` (`getRepoMap`, `getFileRank`, `getCallerSignatures`); future milestones use `getBlastRadius`, `getUnresolvedReferences`, `getConventionSamples`
- Do NOT: re-index at review request time — the index is pre-computed; reviews only read it

## Entry points
- `routes.ts` — `GET /repos/:id/index-state` (drives the **Indexed** badge), `POST /repos/:id/resync`
- `service.ts` — facade: `getRepoMap`, `getFileRank`, `getCallerSignatures`, `getBlastRadius`, `getUnresolvedReferences`, `getConventionSamples`
- `pipeline/full.ts` + `pipeline/incremental.ts` — full and incremental indexing

## Documentation
- README: [`./README.md`](./README.md)
- Learnings: [`./LEARNINGS.md`](./LEARNINGS.md) *(append-only, governed by [engineering-insights-research.md](../../../../engineering-insights-research.md))*

## Conventions
- **Facade pattern** — all downstream consumers call `service.ts` methods; never touch pipeline internals directly.
- **Degrades gracefully** — an unindexed or partially-indexed repo returns empty results (not an error); reviews fall back to diff-only silently.
- Indexing is keyed by **file content hash** — only changed files are re-indexed on incremental runs.
- Toggled globally by `REPO_INTEL_ENABLED` and per-agent by `agents.repo_intel`.

## Gotchas
- In the starter only `getRepoMap` / `getFileRank` / `getCallerSignatures` are wired into the review prompt. `getBlastRadius`, `getUnresolvedReferences`, `getConventionSamples` exist in the facade but feed future milestones only.
- `@ast-grep/napi` requires a prebuilt native binary; install fails on win32 without the prebuilt — the `typecheck` CI job runs on Windows as a gate.
