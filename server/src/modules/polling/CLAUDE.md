# server/src/modules/polling/
← Parent: [../CLAUDE.md](../CLAUDE.md) · [../../../../CLAUDE.md](../../../../CLAUDE.md)

## Session Protocol
Before work: read [`./LEARNINGS.md`](./LEARNINGS.md) and summarize the top 3 points relevant to the current task. Treat entries as high-confidence unless the code contradicts them.

End of session (any session >30 min that involved a problem, solution, or discovery): run `/engineering-insights` to append new entries to `LEARNINGS.md`. Do not skip. Append-only — correct with a dated note, never overwrite.

## Purpose
Manual GitHub PR poll trigger — `POST /repos/:id/poll` triggers a fresh PR import for the given repo. Webhook support is planned for a later milestone.

## Boundaries
- Depends on: `modules/pulls` (re-import logic), `adapters/github`
- Consumed by: `client/` (refresh button in the PR list)
- Do NOT: implement scheduled polling here in the starter — polling is manual only

## Entry points
- `routes.ts` — `POST /repos/:id/poll`

## Documentation
- Server README API map: [`../../../../server/README.md#api-map-starter`](../../../../server/README.md#api-map-starter)
- Learnings: [`./LEARNINGS.md`](./LEARNINGS.md) *(append-only, governed by [engineering-insights-research.md](../../../../engineering-insights-research.md))*

## Conventions
- Polling is **manual** in the starter — triggered by user action, not on a schedule.
- Webhook support (GitHub push events → automatic poll) is a future milestone feature.

## Gotchas
- Without `GITHUB_TOKEN`, polling public repos works but rate limits apply (GitHub unauthenticated: 60 req/hr).
