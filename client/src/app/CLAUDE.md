# client/src/app/
← Parent: [../../../CLAUDE.md](../../../CLAUDE.md) · [../../CLAUDE.md](../../CLAUDE.md)

## Session Protocol
Before work: read [`./LEARNINGS.md`](./LEARNINGS.md) and summarize the top 3 points relevant to the current task. Treat entries as high-confidence unless the code contradicts them.

End of session (any session >30 min that involved a problem, solution, or discovery): run `/engineering-insights` to append new entries to `LEARNINGS.md`. Do not skip. Append-only — correct with a dated note, never overwrite.

## Purpose
Next.js App Router — pages, layouts, and route segments for all DevDigest screens.

## Boundaries
- Depends on: `src/lib/hooks/` (all data), `src/components/` (UI), `@devdigest/shared`
- Consumed by: browser navigation, Next.js router
- Do NOT: put data fetching logic in page files — all queries go through `src/lib/hooks/`

## Entry points
| Route | Purpose |
|-------|---------|
| `/` | redirects to first repo's PR list |
| `/onboarding` | add repository form |
| `/repos/:repoId/pulls` | PR list for a repo |
| `/pulls/:number` | PR detail: overview · diff · findings |
| `/agents` | agent list |
| `/agents/:id` | agent editor (model + system prompt config) |
| `/settings/:section` | API keys · models |

## Documentation
- Client README route map: [`../../../README.md#ui-route-map`](../../../README.md#ui-route-map)
- E2E flow specs: [`../../../../e2e/specs/`](../../../../e2e/specs/)
- Learnings: [`./LEARNINGS.md`](./LEARNINGS.md) *(append-only, governed by [engineering-insights-research.md](../../../engineering-insights-research.md))*

## Conventions
- **Pages are thin** — data fetching via hooks, UI via components, feature logic in colocated `_components/<Name>/`.
- Root `/` redirects to the first repo's PR list — no standalone landing page in the starter.

## Gotchas
- No `/dashboard` route in the starter.
- Real browser journey tests are in `e2e/specs/` — page-level `*.test.tsx` cover component interaction only.
