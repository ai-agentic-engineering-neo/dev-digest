# server/src/modules/repos/
← Parent: [../CLAUDE.md](../CLAUDE.md) · [../../../../CLAUDE.md](../../../../CLAUDE.md)

## Session Protocol
Before work: read [`./LEARNINGS.md`](./LEARNINGS.md) and summarize the top 3 points relevant to the current task. Treat entries as high-confidence unless the code contradicts them.

End of session (any session >30 min that involved a problem, solution, or discovery): run `/engineering-insights` to append new entries to `LEARNINGS.md`. Do not skip. Append-only — correct with a dated note, never overwrite.

## Purpose
Repository CRUD — adding, listing, and deleting repos; triggers git clone + repo-intel indexing on add.

## Boundaries
- Depends on: `adapters/github` (repo validation), `adapters/git` (clone), `modules/repo-intel` (index trigger), `db/`
- Consumed by: `client/` (via `GET /repos`, `POST /repos`, `DELETE /repos/:id`); `modules/pulls` (repo FK)
- Do NOT: perform clone or indexing inline in a route handler — enqueue as a background job

## Entry points
- `routes.ts` — `GET /repos`, `POST /repos`, `DELETE /repos/:id`
- service layer — clone job, repo-intel index trigger

## Documentation
- Server README API map: [`../../../../server/README.md#api-map-starter`](../../../../server/README.md#api-map-starter)
- Learnings: [`./LEARNINGS.md`](./LEARNINGS.md) *(append-only, governed by [engineering-insights-research.md](../../../../engineering-insights-research.md))*

## Conventions
- Clone destination is `DEVDIGEST_CLONE_DIR` (default `./clones`, git-ignored).
- `core.symlinks=false` on all clones (security hardening — no symlink traversal).
- Repo-intel indexing is triggered asynchronously after a successful clone.

## Gotchas
- Without a `GITHUB_TOKEN`, only public repos can be cloned/imported.
- `clones/` is runtime data — never collected by any test suite, never committed.
