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

  AGENTS["/agents"] --> AGENT["/agents/:id<br/>editor (config · skills · context · evals · ci)"]
  CIRUNS["/ci-runs<br/>CI Runs"] -->|"GET /ci/runs<br/>POST /ci/refresh"| API
  AGENT -->|"/agents/:id/ci/preview · /agents/:id/export-ci(/zip) · /agents/:id/ci/(installations|update)"| API
  EVALS["/evals<br/>Eval Dashboard"] --> AGENTEVAL["/evals/:agentId<br/>history, trend, compare"]
  EVALS -->|"GET /evals/dashboard<br/>POST /eval-runs/run-all"| API
  AGENTEVAL -->|"GET /evals/agents/:id?days= · /eval-runs/:id<br/>POST /agents/:id/eval-runs · /agents/:id/versions/:n/promote"| API
  AGENT -->|"/agents/:id/eval-cases · /eval-cases/:id(/run) · /agents/:id/eval-runs"| API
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

**Evals (M6).** All data hooks are in `src/lib/hooks/evals.ts`; a run that is
`running` is re-read every 2 s (`EVAL_POLL_MS`) and the views that show its
numbers refresh when it ends. Mutations show their errors inline.

- `/evals` (`src/app/evals/`, sidebar item "Eval Dashboard") lists every agent
  that has cases with its latest suite run and a recall sparkline, the newest
  runs, and "Run all agents", which reports the agents it skipped and why.
- `/evals/:agentId` (`src/app/evals/[agentId]/`) shows the agent's metric
  cards with deltas, a regression alert, a trend chart, "Run eval" and the runs
  table. The range (7, 30 or 90 days) lives in `?days=`.
- The runs table and the compare modal are `src/components/eval-runs/`. Compare
  shows two finished runs: metric changes, cases whose result flipped, and a
  line diff of the two system prompts (`src/lib/line-diff.ts`). Promote makes
  the newer run's agent version active through `usePromoteAgentVersion`; it is
  offered only when that version is not already active and the run is not a
  `sensitivity` run (`canPromote`).
- The agent editor's Evals tab (`?tab=evals`, `EvalsTab`) lists the agent's
  cases, runs the suite or one case, and edits cases with the shared
  `src/components/eval-case-editor/`.
- On the PR page, `FindingCard` has "Turn into eval case". It is enabled for an
  accepted or dismissed finding, opens the editor on the draft from
  `POST /findings/:id/eval-case-draft` (nothing is saved until you confirm), and
  links to the owning agent's Evals tab when the finding already is a case.
- Number formatting (`formatRate`, `formatDeltaPoints`, `formatCost`) is in
  `src/lib/eval-metrics.ts`. Case diffs and prompts render as plain text.

- The agent editor's CI tab (`?tab=ci`, `CiTab` under
  `AgentEditor/_components/`) lists the agent's installations (state, workflow
  version, "Outdated", latest run), sets "Fail CI on" (saved on change; `any` is
  set on the Config tab), updates outdated installations, and shows the agent's
  runs. "Add to CI" opens the `ExportWizard` (Target, Preview, Configure,
  Install): it previews the generated files, lets you edit all but the runner,
  and either opens a PR or downloads `devdigest-ci.zip` (`api.postBlob` plus
  `src/lib/download.ts`). The setup docs link is one constant, `SETUP_DOCS_URL`,
  pointing at [`docs/ci-export.md`](../docs/ci-export.md). File contents render
  only inside a textarea.
- `/ci-runs` (`src/app/ci-runs/`, "CI Runs" under the sidebar's GLOBAL section
  in `src/vendor/ui/nav.ts`) shows every ingested run with filters for period
  (7, 30 or 90 days), agent, repository and status, kept in the URL
  (`?period=&agent=&repo=&status=`). It posts `/ci/refresh` every 60 seconds
  while the browser tab is visible, and "Refresh" sends `manual: true`. The table
  is the shared `src/components/ci-runs-table/`; the Actions link renders only
  for `https://github.com/` URLs. Data hooks are in `src/lib/hooks/ci.ts`; the
  routes are in the [server README](../server/README.md#export-to-ci-m6).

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
