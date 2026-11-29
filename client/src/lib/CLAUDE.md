# client/src/lib/
← Parent: [../../../CLAUDE.md](../../../CLAUDE.md) · [../../CLAUDE.md](../../CLAUDE.md)

## Session Protocol
Before work: read [`./LEARNINGS.md`](./LEARNINGS.md) and summarize the top 3 points relevant to the current task. Treat entries as high-confidence unless the code contradicts them.

End of session (any session >30 min that involved a problem, solution, or discovery): run `/engineering-insights` to append new entries to `LEARNINGS.md`. Do not skip. Append-only — correct with a dated note, never overwrite.

## Purpose
API client, TanStack Query hooks, and test utilities — the data layer between the UI and the Fastify API.

## Boundaries
- Depends on: `@devdigest/shared` (Zod contracts for response types), TanStack Query
- Consumed by: `src/app/` pages and `src/components/` features
- Do NOT: put fetch calls in components — all data access goes through hooks in `hooks/`

## Entry points
- `api.ts` — `fetch` wrapper: base URL from `NEXT_PUBLIC_API_BASE`, structured error handling, JSON parsing
- `hooks/` — TanStack Query hooks: `useRepos`, `usePulls`, `useAgents`, `useReviews`, `useFindings`, `useSettings`, …
- `test/` — test setup: `fetch` mock, query client factory for vitest + jsdom

## Documentation
- Client README: [`../../../README.md`](../../../README.md)
- Learnings: [`./LEARNINGS.md`](./LEARNINGS.md) *(append-only, governed by [engineering-insights-research.md](../../../engineering-insights-research.md))*

## Conventions
- **One hook per resource.** Don't inline `api.ts` calls in components — always abstract through a named hook.
- **TanStack Query only** — not SWR, not `useEffect`+`useState` for server data.
- **Response types from `@devdigest/shared`** — do not define local DTO types that duplicate the shared Zod contracts.
- In tests, `fetch` is mocked via `test/` setup — no real API calls in component/hook tests.

## Gotchas
- `NEXT_PUBLIC_API_BASE` is baked in at build time (Next.js env var prefix `NEXT_PUBLIC_`). Wrong value → all fetch calls go to the wrong origin silently.
- TanStack Query cache keys must match the route params exactly — a key mismatch causes stale data to be served from cache without a network request.
