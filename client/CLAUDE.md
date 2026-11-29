# `@devdigest/web` — client
← Parent: [../CLAUDE.md](../CLAUDE.md)

## Session Protocol
Before work: read [`./LEARNINGS.md`](./LEARNINGS.md) and summarize the top 3 points relevant to the current task. Treat entries as high-confidence unless the code contradicts them.

End of session (any session >30 min that involved a problem, solution, or discovery): run `/engineering-insights` to append new entries to `LEARNINGS.md`. Do not skip. Append-only — correct with a dated note, never overwrite.

## Purpose
Next.js 15 studio — the DevDigest UI: import repos, browse PRs, run reviews, read grounded findings, and author agents.

## Boundaries
- Depends on: `@devdigest/shared` (via `src/vendor/shared`), `@devdigest/ui` (via `src/vendor/ui`), Fastify API at `NEXT_PUBLIC_API_BASE`
- Consumed by: users (browser)
- Do NOT: import from `server/` or `reviewer-core/` directly; all data goes through `src/lib/api.ts`

## Entry points
- `src/app/` — Next.js App Router routes and layouts
- `src/lib/api.ts` — fetch wrapper + error handling
- `src/lib/hooks/` — TanStack Query hooks (`useRepos`, `usePulls`, `useAgents`, …)
- `src/components/app-shell/` — nav, breadcrumbs, `g`+key keyboard shortcuts

## Documentation
- README: [`./README.md`](./README.md)
- Testing strategy: [`../TESTING.md`](../TESTING.md)
- E2E flows: [`../e2e/README.md`](../e2e/README.md)
- Learnings: [`./LEARNINGS.md`](./LEARNINGS.md) *(append-only, governed by [engineering-insights-research.md](../engineering-insights-research.md))*

## Conventions
- **Pages are thin.** Feature logic lives in colocated `_components/<Name>/` folders alongside `*.test.tsx`.
- **All data fetching via hooks.** No inline `fetch` in components — every query goes through `src/lib/hooks/`.
- **TanStack Query** (not SWR) for server state.
- **i18n via `next-intl`.** Locale messages in `messages/<locale>/*.json`.
- **UI primitives vendored** in `src/vendor/ui` (`@devdigest/ui`) — do not edit in place.
- **Tests run with fetch mocked** (jsdom + vitest) — no API, DB, or browser needed.

## Gotchas
- `NEXT_PUBLIC_API_BASE` must be set (default `http://localhost:3001`); wrong value → silent fetch failures.
- Root `/` redirects to the first repo's PR list — no standalone landing page in the starter.
- Real browser journeys (client + API + seeded DB) are in `e2e/` — component tests cover interaction only.
