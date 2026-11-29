# server/src/modules/workspace/
← Parent: [../CLAUDE.md](../CLAUDE.md) · [../../../../CLAUDE.md](../../../../CLAUDE.md)

## Session Protocol
Before work: read [`./LEARNINGS.md`](./LEARNINGS.md) and summarize the top 3 points relevant to the current task. Treat entries as high-confidence unless the code contradicts them.

End of session (any session >30 min that involved a problem, solution, or discovery): run `/engineering-insights` to append new entries to `LEARNINGS.md`. Do not skip. Append-only — correct with a dated note, never overwrite.

## Purpose
Workspace metadata — `GET /workspace` returns the current workspace context (single workspace in the starter, MVP).

## Boundaries
- Depends on: `db/`
- Consumed by: `client/` (global app context — workspace name, feature flags)
- Do NOT: add multi-tenancy here in the starter — single workspace is a deliberate MVP constraint

## Entry points
- `routes.ts` — `GET /workspace`

## Documentation
- Server README API map: [`../../../../server/README.md#api-map-starter`](../../../../server/README.md#api-map-starter)
- Learnings: [`./LEARNINGS.md`](./LEARNINGS.md) *(append-only, governed by [engineering-insights-research.md](../../../../engineering-insights-research.md))*

## Conventions
- Single workspace per installation in the starter. Multi-workspace support is a future milestone.
- Workspace is seeded automatically by `db/seed.ts`.

## Gotchas
- `LocalNoAuthProvider` returns the seeded system user and default workspace — there is no login flow.
