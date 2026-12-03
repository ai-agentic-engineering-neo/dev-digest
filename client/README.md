# `@devdigest/web` — the studio (Next.js 15)

The DevDigest UI: import repos, browse pull requests, run and read AI reviews,
and author agents. App Router + React Server/Client components, data via
**TanStack Query** hooks over the Fastify API. (This is the starter surface;
later milestones add the Skills, Memory, Eval, Blast/Brief, multi-agent, CI, and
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

  AGENTS["/agents"] --> AGENT["/agents/:id<br/>editor (config · skills)"]
  SKILLS["/skills"] --> SKILL["/skills/:id<br/>config · preview · stats · versions"]
  SETTINGS["/settings/:section<br/>API keys · models"]

  PULLS -->|"GET /repos/:id/pulls · /repos/:id/index-state"| API
  PR -->|"GET /pulls/:id · /pulls/:id/smart-diff · /reviews · /pulls/:id/comments<br/>POST /pulls/:id/review · /findings/:id/(accept|dismiss)"| API
  AGENTS -->|"/agents · /agents/:id · /agents/:id/skills"| API
  SKILLS -->|"GET/POST /skills · GET/PUT/DELETE /skills/:id"| API
  SKILL -->|"/skills/:id/agents · /stats · /versions · /versions/:v/restore"| API
  SETTINGS -->|"/settings · /providers"| API
```

The **Files changed** tab (`src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/`)
has two orders behind one toggle: **Smart** (opt-in; files grouped core → tests →
wiring → docs → boilerplate, with Core, Tests and Wiring open and Docs and Boilerplate
collapsed) and **Original** (the flat API order, the default). Smart order and inline findings are
shown only when `smartDiff.head_sha` equals `pr.head_sha`; on a mismatch the client
refetches once, then falls back to Original order with a notice. Finding state comes
from `usePrReviews` only, never from `finding_lines`. The shared `src/components/diff-viewer`
renders the inline annotations, and, in Smart order, a "Show findings (N)" / "Hide findings (N)" toggle reveals or hides the findings (hidden by default). A token line ("N new tokens · built on M from last review") shows what the cached reviews cost; N stays 0 when only the order changes and grows when a new review run lands.

Cross-cutting chrome lives in `src/components/app-shell` (nav, breadcrumbs,
`g`-then-key shortcuts: `g p` pull requests, `g s` skills, `g a` agents). The
agent editor and the Skills page share the master-detail shell in
`src/components/list-detail`. Pages are thin; feature logic sits in colocated
`_components/<Name>/` folders, each with its own `*.test.tsx`.

## Testing

Component/interaction tests (`*.test.tsx`) run under vitest + jsdom with `fetch`
mocked, so they need neither the API nor a browser. The real browser journeys
(client + API + seeded DB) are covered by the deterministic agent-browser suite
in [`../e2e`](../e2e/README.md) and the `e2e-web.yml` workflow. See
[`../TESTING.md`](../TESTING.md).
