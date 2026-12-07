# Blast radius (client)

**Status:** implemented on `feat/hw4-mentor-feedback` in steps A `211186c`, B `05680e9`, C `b4eec67`;
merge not stated · server side: `server/specs/blast-radius.md`

How the card loads its data today: [`../docs/pr-page-data-flow.md`](../docs/pr-page-data-flow.md#blast-radius-and-prior-prs).
Server rules: [`../../server/docs/blast-radius.md`](../../server/docs/blast-radius.md). The browser flow
(e2e) is not part of this feature; no flow was added. A screenshot check is not recorded here.

## Goal
On the Overview tab the reader sees, next to the PR intent, what else the PR can break: counts, callers as
GitHub links, endpoints and cron jobs, as a tree or a graph, and the earlier merged PRs that touched the
same files.

## Scope
In (built):
- Card `BlastRadiusCard` on Overview, beside `IntentCard`; hooks `usePrBlastRadius`, `usePrPriorPulls`,
  `useReindexBlast`; strings in `messages/en/blast.json`; the `blast` namespace in the test harness.
- Tree and Graph views, full-screen graph in `Modal`, Prior PRs section, incomplete-index mark with Re-index.

Out:
- Changes to `BlastRadius` for the client or to `mcp-server`.
- Edges from a caller to an endpoint (the contract has endpoints per symbol, so edges start at the symbol).
- A `Maximize` icon (none in `vendor/ui`; the button is text).
- A graph library: the graph is hand-laid SVG.

## Design

### Placement and data
`OverviewTab` renders `IntentCard` and `BlastRadiusCard` in one grid that wraps when narrow
(`auto-fit`, `minmax(min(360px, 100%), 1fr)`): `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/styles.ts:5`,
`.../OverviewTab/OverviewTab.tsx:26`. The page passes `repoId`, `prUpdatedAt={detailUpdatedAt}`,
`repoFullName` and `headSha`: `client/src/app/repos/[repoId]/pulls/[number]/page.tsx:162`.

### Parts
Paths below start at `.../BlastRadiusCard/` =
`client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/BlastRadiusCard/`.

| Part | What it does | Where |
|---|---|---|
| Card | loading, error with Retry, stats, summary, Tree/Graph switch, full-screen modal, Prior PRs below | `.../BlastRadiusCard/BlastRadiusCard.tsx:43` |
| Stats | four numbers with icons: symbols, callers, endpoints (blue), crons (orange) | `.../BlastRadiusCard/BlastRadiusCard.tsx:109`, `.../BlastRadiusCard/helpers.ts:30` |
| Incomplete-index mark | `role="status"`, label, reason text, Re-index button when `repoId` is known | `.../BlastRadiusCard/BlastRadiusCard.tsx:163` (`DegradedMark`) |
| Re-index | POST resync, then watch the index state until `lastIndexedSha` or `updatedAt` moves, then re-read the blast | `.../BlastRadiusCard/hooks/useReindexBlast.ts:13` |
| Tree | collapsible group per symbol (`aria-expanded`, first one open), `file:line` links with the function name beside, endpoint and cron chips, empty states `noSymbols` / `noDownstream` | `.../BlastRadiusCard/_components/BlastTree/BlastTree.tsx:19`, empty states `:30` |
| Graph | SVG with four columns Changed, Callers, Endpoints, Crons; hover or focus lights the path; caller nodes are links | `.../BlastRadiusCard/_components/BlastGraph/BlastGraph.tsx:31` |
| Graph rules | `buildBlastGraph`, `layoutGraph`, `activePath` (pure) | `.../BlastRadiusCard/_components/BlastGraph/helpers.ts:37`, `:78`, `:95` |
| Prior PRs | collapsed by default with a count; list, empty, no-token and unavailable states | `.../BlastRadiusCard/_components/PriorPrs/PriorPrs.tsx:21` |

Rules worth knowing:
- Everything that comes from the index or GitHub is rendered as text. Caller links go through
  `githubBlobUrl` with `target="_blank" rel="noopener noreferrer"`; without `repoFullName` the label is plain
  text: `.../BlastRadiusCard/helpers.ts:53` (`callerHref`).
- Graph nodes come from `downstream` only; a symbol without callers is not drawn. Switching Tree and Graph
  sends no request: both read the same answer.
- Prior PR errors do not use `role="alert"`, so they are not confused with a blast error. The no-token state
  has no Retry (`.../BlastRadiusCard/_components/PriorPrs/PriorPrs.tsx:38`).
- Full screen is offered only in the Graph view with at least one group:
  `.../BlastRadiusCard/BlastRadiusCard.tsx:141`.
- `useReindexBlast` lives in `hooks/` next to the card, using `useResyncRepoIntel` and `useRepoIntelStatus`
  from `client/src/lib/hooks/repo-intel.ts:40`, `:30`.

## Acceptance
Tests, all with `fetch` mocked:
- Hooks, enabled only when `prUpdatedAt > 0`: `client/src/lib/hooks/blast.test.tsx`.
- Stats, `linkSha`, `callerHref`: `.../BlastRadiusCard/helpers.test.ts`.
- Card (stats, summary, links, chips, empty, degraded, error, view switch, modal):
  `.../BlastRadiusCard/BlastRadiusCard.test.tsx`.
- Graph rules and rendering (columns, hover and focus highlight, empty): `.../BlastRadiusCard/_components/BlastGraph/helpers.test.ts`,
  `.../BlastRadiusCard/_components/BlastGraph/BlastGraph.test.tsx`.
- Prior PRs states: `.../BlastRadiusCard/_components/PriorPrs/PriorPrs.test.tsx`.
- Layering: `client/src/lib/architecture.test.ts`, `client/src/lib/shared-imports.test.ts`.

| Step | Criteria | Built |
|---|---|---|
| A | section under Intent with `aria-label`; four counts and the server summary; `file:line` links to `/blob/<sha>/...#L<line>`; endpoint and cron chips; `noDownstream` text; degraded mark with reason; all strings in `blast.json` | yes, `BlastRadiusCard.tsx:48` (`aria-label`), `:124` (summary) |
| B | crons apart from endpoints with their own colour; symbols collapse; caller count per symbol (`callerCount`); stat icons; two columns with Intent; Re-index button | yes, see table above |
| C | Tree/Graph switch with `aria-pressed`; four-column graph with path highlight; full screen with X and Escape; empty graph text; caller function name on the graph node; Prior PRs section | yes, `BlastRadiusCard.tsx:126`, `:153` |

Test names were not re-read; the list above follows file names and the plans' criteria.

## Deviations from the plans
- Empty states (`noSymbols`, `noDownstream`) are in `BlastTree`, not in the card
  (`.../BlastRadiusCard/_components/BlastTree/BlastTree.tsx:30`).
- `useReindexBlast` is a separate hook file in `.../BlastRadiusCard/hooks/`; the plan described the logic as
  a pattern inside the card.
- The caller function name beside `file:line` (M2) is rendered by `BlastTree.tsx:89`
  (plan C cited `BlastRadiusCard.tsx:214`, from before the split).
