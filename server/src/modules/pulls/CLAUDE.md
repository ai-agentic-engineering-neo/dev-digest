# server/src/modules/pulls/
← Parent: [../CLAUDE.md](../CLAUDE.md) · [../../../../CLAUDE.md](../../../../CLAUDE.md)

## Session Protocol
Before work: read [`./LEARNINGS.md`](./LEARNINGS.md) and summarize the top 3 points relevant to the current task. Treat entries as high-confidence unless the code contradicts them.

End of session (any session >30 min that involved a problem, solution, or discovery): run `/engineering-insights` to append new entries to `LEARNINGS.md`. Do not skip. Append-only — correct with a dated note, never overwrite.

## Purpose
Pull request import and storage — fetches PR data from GitHub (diff, commits, body, linked issue, comments) and persists it locally.

## Boundaries
- Depends on: `adapters/github` (PR fetch), `db/`
- Consumed by: `client/` (PR list, PR detail); `modules/reviews` (needs pull data for review run); `modules/polling` (triggers re-import)
- Do NOT: trigger review runs from here — that's `modules/reviews`

## Entry points
- `routes.ts` — `GET /repos/:id/pulls` (list), `GET /pulls/:id` (detail), `GET /pulls/:id/comments`, `POST /repos/:id/pulls` (import)

## Documentation
- Server README API map: [`../../../../server/README.md#api-map-starter`](../../../../server/README.md#api-map-starter)
- Learnings: [`./LEARNINGS.md`](./LEARNINGS.md) *(append-only, governed by [engineering-insights-research.md](../../../../engineering-insights-research.md))*

## Conventions
- PRs are stored with their full diff, commit list, body, and linked issue — no lazy loading at review time.
- Comment import is separate from PR import; comments are stored and shown in the UI but not currently included in the review prompt.

## Gotchas
- Without `GITHUB_TOKEN`, only public repo PRs can be imported.
- Diffs can be large — truncation thresholds are applied before passing to the review engine.
