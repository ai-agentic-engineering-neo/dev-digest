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

  AGENTS["/agents"] --> AGENT["/agents/:id<br/>editor (config)"]
  SETTINGS["/settings/:section<br/>API keys · models"]

  PULLS -->|"GET /repos/:id/pulls · /repos/:id/index-state"| API
  PR -->|"GET /pulls/:id · /reviews · /pulls/:id/comments · /pulls/:id/smart-diff · /pulls/:id/blast · /pulls/:id/history<br/>POST /repos/:id/resync · POST /pulls/:id/review · /findings/:id/(accept|dismiss)"| API
  AGENTS -->|"/agents · /agents/:id"| API
  SETTINGS -->|"/settings · /providers"| API
```

Cross-cutting chrome lives in `src/components/app-shell` (nav, breadcrumbs,
`g`-then-key shortcuts). Pages are thin; feature logic sits in colocated
`_components/<Name>/` folders, each with its own `*.test.tsx`.

## Files changed tab (Smart Diff)

`DiffTab` (`src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/DiffTab.tsx`)
shows the PR's files in one of two orders. The toggle at the top of the tab
switches between them, and **Smart order** is the default (`DEFAULT_DIFF_ORDER`
in `DiffTab/constants.ts`).

- **Smart order** groups files by role in the fixed order Core, Tests, Wiring,
  Docs, Boilerplate (`SMART_DIFF_ROLE_ORDER` in `src/lib/smart-diff.ts`, a runtime
  mirror of the server's `ROLE_ORDER`). The grouping comes from
  `GET /pulls/:id/smart-diff` through `useSmartDiff` (`src/lib/hooks/smart-diff.ts`);
  see [server/README.md](../server/README.md#smart-diff) for the classifier.
  Docs and Boilerplate start collapsed (`COLLAPSED_ROLES`). Each group header is
  sticky below the PR header (`use-sticky-top.ts` measures the element marked
  `data-pr-detail-header`) and shows a files-with-findings counter and file count.
  The counter appears only once the PR has at least one review. Before that, the
  tab shows "Review not run yet".
- **Original order** is the flat GitHub order. The tab also falls back to it, with
  a short notice, when the smart-diff request fails.

`buildRenderGroups` (`DiffTab/helpers.ts`) joins the server grouping with the PR's
files and findings. A file the response doesn't list goes into Core.

**Finding comments in the diff.** Each finding renders right under the line it
starts on, with a severity stripe and label on the line and a severity dot on the
file header. The group counter dot shows the highest severity in the group.
Dismissed findings don't count towards a dot. A finding whose start line isn't in
the file's patch is listed at the end of that file under "findings outside the
diff" (`OffPatchFindings`). The shared **Show/Hide comments** button toggles
finding cards together with GitHub comments; dots, stripes and labels stay visible.

**Render-slot design.** `src/components/diff-viewer` knows nothing about the PR
route's `FindingCard`. `DiffViewer` takes an optional `findings: DiffFindingApi`
(`diff-viewer/findings.ts`), next to `commenting`. It carries the findings, the
`show` flag and a `renderFinding(finding)` slot. `DiffTab` fills the slot with the
route's `FindingCard` and `useFindingAction()`, so accept and dismiss work in
place. Without `findings`, the viewer renders as before.

**Refetching.** `useSmartDiff` uses `staleTime: 0`. Finding actions, deleting a
run or review, and a run that finishes while the tab is open
(`useReviewResultsSync` in `src/lib/hooks/reviews.ts`) invalidate the
smart-diff and reviews queries.

## Overview tab: Blast radius card

`PrBrief` (`.../pulls/[number]/_components/PrBrief/PrBrief.tsx`) renders
`BlastRadiusCard` in the right column, next to the Intent card. The card shows
what else the diff can affect, read from the repo-intel index (no model call).
Server side: [server/README.md](../server/README.md#blast-radius). Spec:
[specs/M4-blast-radius.md](specs/M4-blast-radius.md).

Hooks live in `src/lib/hooks/blast.ts`:

| Hook | Does |
|---|---|
| `useBlastRadius(prId)` | `GET /pulls/:id/blast` |
| `usePriorPrs(prId)` | `GET /pulls/:id/history`; `staleTime` 5 min, `retry: false` |
| `useResyncBlast(repoId, prId)` | `POST /repos/:id/resync`, then polls `GET /repos/:id/index-state` (`useRepoIntelStatus`) until `updatedAt` is newer than the click, then refetches the blast map; gives up after `RESYNC_POLL_TIMEOUT_MS` (130 s) |

Query keys come from `blastKeys` (`blast.ts`) and `repoIntelKeys` (`repo-intel.ts`).

The card (`.../PrBrief/_components/BlastRadiusCard/`) shows:

- A summary row: symbols, callers (with the indirect count), endpoints, cron/jobs.
- A Tree / Graph switch, hidden when nothing is downstream. The choice is local
  state, not in the URL. `BlastTree` has one collapsible row per symbol in rank
  order (the first is open). Callers are `file:line` links built with
  `githubBlobUrl(repoFullName, ref ?? baseRef, file, line)`. Indirect callers are
  nested under their `via` caller. Endpoint chips and cron chips are separate rows.
  `BlastGraph` is a dependency-free SVG.
- `IndexDegradedNotice`: an "Index incomplete" badge with the reason and a Resync
  button. There is no button for `flag_off` (`RESYNCABLE` in
  `IndexDegradedNotice/constants.ts`).
- Empty states `noSymbols` and `noDownstream`, and an error state with Retry.
- `PriorPrs`: a collapsible "Prior PRs touching these files" list with a count.
  It shows a message when GitHub is unavailable.

All copy comes from `messages/en/blast.json`. Links use the index's `ref`
(its last indexed commit), so line numbers may differ from the PR head.

## Testing

Component/interaction tests (`*.test.tsx`) run under vitest + jsdom with `fetch`
mocked, so they need neither the API nor a browser. The real browser journeys
(client + API + seeded DB) are covered by the deterministic agent-browser suite
in [`../e2e`](../e2e/README.md) and the `e2e-web.yml` workflow. See
[`../TESTING.md`](../TESTING.md).
