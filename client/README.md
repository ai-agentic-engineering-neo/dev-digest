# `@devdigest/web` — the studio (Next.js 15)

The DevDigest UI: import repos, browse pull requests, run and read AI reviews,
and author agents. App Router + React Server/Client components, data via
**TanStack Query** hooks over the Fastify API. (This is the starter surface;
later milestones add the Memory, Eval, Blast/Brief, multi-agent, CI, and
dashboard screens.)

- **Stack:** Next.js 15 (App Router), React 19, TanStack Query, `next-intl`
  (messages in `messages/<locale>/*.json`), `recharts`, `mermaid`,
  `react-markdown`. UI primitives are vendored under `src/vendor/ui`
  (`@devdigest/ui`) and shared Zod contracts under `src/vendor/shared`
  (`@devdigest/shared`).
- **API base:** `NEXT_PUBLIC_API_BASE` (default `http://localhost:3001`), used by
  `src/lib/api.ts`. Every data hook lives in `src/lib/hooks/*`.
- **Run:** `pnpm dev` (`:3000`). **Test:** `pnpm test` (vitest + jsdom, fetch
  mocked — no API needed). **Typecheck:** `pnpm typecheck`.

## UI route map

Routes (`src/app/**/page.tsx`) and the API surface each leans on (via
`src/lib/hooks/*` → `src/lib/api.ts`):

```mermaid
flowchart TD
  ROOT["/"] -->|"useRepos → GET /repos"| PULLS["/repos/:repoId/pulls<br/>PR list"]
  ONB["/onboarding<br/>add repo"] -->|"POST /repos"| API[("Fastify API")]
  PULLS --> PR["/pulls/:number<br/>review detail<br/>(overview · diff · findings)"]

  PULLS ~~~ CONV["/repos/:repoId/conventions<br/>extract · decide · create skill"]

  AGENTS["/agents<br/>list · editor of the first agent"] --> AGENT["/agents/:id<br/>list · editor (config · skills)"]
  SKILLS["/skills<br/>list · create · import"] --> SKILL["/skills/:id<br/>config · preview · evals · stats · versions"]
  SETTINGS["/settings/:section<br/>API keys · models"]

  PULLS -->|"GET /repos/:id/pulls · /repos/:id/index-state"| API
  PR -->|"GET /pulls/:id · /reviews · /pulls/:id/comments · /pulls/:id/intent · /pulls/:id/smart-diff · /pulls/:id/blast · /pulls/:id/history<br/>POST /pulls/:id/comments · /pulls/:id/review · /findings/:id/(accept|dismiss) · /pulls/:id/intent (+ /recompute)"| API
  AGENTS -->|"/agents · /agents/:id (+ /skills) · /providers/:id/models · /skills · /skills/count-tokens"| API
  SKILLS -->|"/skills · /skills/:id (versions · stats) · /skills/import · /skills/count-tokens"| API
  SETTINGS -->|"/settings · /providers"| API
  CONV -->|"/repos · /repos/:id/conventions (extract · :conventionId · skill-preview · skill) · /skills/count-tokens"| API
```

The Overview tab of the PR page shows the intent and, beside it, the Blast radius card: it reads
`/pulls/:id/blast` (changed symbols, callers, endpoints, crons; Tree or Graph view) and
`/pulls/:id/history` (prior merged PRs touching the same files). Details:
[`docs/pr-page-data-flow.md`](docs/pr-page-data-flow.md#blast-radius-and-prior-prs),
[`specs/blast-radius.md`](specs/blast-radius.md).

Cross-cutting chrome lives in `src/components/app-shell` (nav, breadcrumbs,
`g`-then-key shortcuts). Pages are thin; feature logic sits in colocated
`_components/<Name>/` folders, each with its own `*.test.tsx`.

## Testing

Component/interaction tests (`*.test.tsx`) run under vitest + jsdom with `fetch`
mocked, so they need neither the API nor a browser. The real browser journeys
(client + API + seeded DB) are covered by the deterministic agent-browser suite
in [`../e2e`](../e2e/README.md) and the `e2e-web.yml` workflow. See
[`../TESTING.md`](../TESTING.md).
