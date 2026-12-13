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

  AGENTS["/agents"] --> AGENT["/agents/:id<br/>editor (config · skills · context)"]
  SKILLS["/skills"] --> SKILL["/skills/:id<br/>config · preview · versions · context"]
  CTX["/repos/:repoId/context<br/>project documents (?path=)"]
  SETTINGS["/settings/:section<br/>API keys · models"]

  PULLS -->|"GET /repos/:id/pulls · /repos/:id/index-state"| API
  PR -->|"GET /pulls/:id · /reviews · /pulls/:id/comments · /pulls/:id/intent · /pulls/:id/blast · /pulls/:id/prior · /pulls/:id/brief<br/>POST /pulls/:id/review · /pulls/:id/intent/recompute · /pulls/:id/brief · /findings/:id/(accept|dismiss)"| API
  AGENTS -->|"/agents · /agents/:id · /agents/:id/skills · /agents/:id/context"| API
  SKILLS -->|"/skills · /skills/:id · /versions · /import(/preview) · /skills/:id/context"| API
  AGENT -->|"/repos/:id/context · /repos/:id/context/file"| API
  SKILL -->|"/repos/:id/context · /repos/:id/context/file"| API
  CTX -->|"/repos/:id/context · /repos/:id/context/file"| API
  SETTINGS -->|"/settings · /providers"| API
```

The PR detail Overview tab shows the `IntentCard` and, beside it, the `BlastRadiusCard`
(`_components/OverviewTab/_components/BlastRadiusCard/`, `GET /pulls/:id/blast` through
`src/lib/hooks/blast.ts`: summary stats, one section per changed symbol with linked
callers and endpoint/cron chips, a banner with a Resync button when the index is degraded, a Tree/Graph toggle, and a Prior PRs accordion loaded on open). The IntentCard (`_components/IntentCard/`,
data from `src/lib/hooks/intent.ts`). A ready record renders top to bottom: the
header with change-type and confidence badges, the intent as an italic quote,
the In scope and Out of scope columns (an empty column says "None stated"; both
hide only when both lists are empty), risk-area chips from `_components/RiskAreas`
(label visible, kind and paths in the `title`; no heading when `risk_areas` is
empty), the stale notice, a collapsed "Sources (N)" list, and the footer with
Recompute. Risk areas are hints, never findings. The run trace drawer shows the intent step of each run.

The Overview tab starts with the PR Brief section, laid out as in the design:
the verdict banner or summary on top, the Intent card (with the brief's risk
areas inside it) beside the Blast radius card, and Review focus below
(`PrBriefCard` in
`_components/OverviewTab/_components/PrBriefCard/`, hooks in
`src/lib/hooks/brief.ts`). `usePrBrief` reads the stored brief with
`GET /pulls/:id/brief`; opening the page never calls the model. The Generate
button (Refresh once a brief exists) runs `POST /pulls/:id/brief` through
`useGenerateBrief` and replaces the cached response. A ready brief shows the
newest review verdict banner, the summary, the risk areas (each expands to its
explanation) and the Review focus list; an "Out of date" note appears when
`stale` is true, and one note per `missing` and `trimmed` value. A missing API
key shows a link to Settings → Models; any other failure shows the message with
Retry. Model text is rendered as plain text. When a brief exists the IntentCard
hides its risk-area chips (`hideRiskAreas`), because the brief shows the risks.

A risk reference or focus item is a button that opens the file in Files changed
through the deep link `?tab=diff&file=<path>&line=<n>`. `page.tsx` writes it
with `diffDeepLinkQuery` and reads it with `readDiffFocus` (`helpers.ts`); a
`line` that is not a positive integer is dropped and the file still opens. The
file must be in the PR's diff, otherwise a toast says so and nothing changes.
`DiffTab` passes the focus to `DiffViewer`; the matching `FileCard` expands
(its Smart Diff group too), scrolls the marked line into view (the file header
when the line is not rendered) and `CodeLine` marks it with a "Jump target"
image.

The agent editor and the skill detail each have a Context tab (`?tab=context`)
that renders one shared component, `ContextDocsPanel` in
`src/components/context-docs/`. It works on the active repository
(`useActiveRepo`; with none it links to `/onboarding`). It shows the repository's
documents from `GET /repos/:id/context` with a file preview
(`GET /repos/:id/context/file`, rendered through `Markdown`), the ordered list the
owner attaches (saved with `PUT …/context?repoId=`, optimistic and restored on
error), the documents an agent inherits from its skills, and an estimated token
total. Hooks are in `src/lib/hooks/context.ts`; reordering helpers `moveItem` and
`canMove` are in `src/lib/list-order.ts`. The run trace drawer lists each
document of `specs_read` with its tokens and status, and the clone commit.

The Project Context page (`src/app/repos/[repoId]/context/`, sidebar item
"Project Context" under WORKSPACE) is read-only. `ProjectContextView` shows the
listing as a filterable folder tree (`DocTree`) and the selected document in
`DocPane`, rendered through `Markdown`. The open document lives in `?path=`;
only a click writes it, and without it the first file is shown. `DocPane`
shows "Used by N agents" from `used_by` and expands to links to
`/agents/:id?tab=context`. Tree building and selection are in the route's
`helpers.ts`; `filterDocs`, `fileName` and `dirName` are shared with
`ContextDocsPanel` in `src/lib/context-docs.ts`. The listing waits for the repo
list, and a 404 on the file request shows "Document not found".

Cross-cutting chrome lives in `src/components/app-shell` (nav, breadcrumbs,
`g`-then-key shortcuts). Pages are thin; feature logic sits in colocated
`_components/<Name>/` folders, each with its own `*.test.tsx`.

## Testing

Component/interaction tests (`*.test.tsx`) run under vitest + jsdom with `fetch`
mocked, so they need neither the API nor a browser. The real browser journeys
(client + API + seeded DB) are covered by the deterministic agent-browser suite
in [`../e2e`](../e2e/README.md) and the `e2e-web.yml` workflow. See
[`../TESTING.md`](../TESTING.md).

## More

[Docs](docs/README.md) · [Repo docs](../docs/README.md) · [Specs](specs/README.md) · [Insights](INSIGHTS.md) · [Main README](../README.md)
