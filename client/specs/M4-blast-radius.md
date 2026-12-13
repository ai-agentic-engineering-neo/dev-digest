# M4 — Blast Radius (client)

Status: draft

## Problem

On the PR page a reviewer sees the diff and the intent, but not which callers,
HTTP endpoints and crons the changed code reaches. The server now exposes this
as `GET /pulls/:id/blast`; the studio has no place to show it.

## Goals

- A **Blast radius** card on the PR **Overview** tab, beside the Intent card
  (two-column grid, as anticipated in `M3-intent-layer.md`), with the PR
  description below both.
- It shows a summary row, one section per changed symbol with its callers
  (links to the exact GitHub line at the PR head), endpoint chips and cron
  chips, plus empty, degraded, loading and error states.
- (P3) The sections are a collapsible tree with a Tree/Graph toggle; the graph
  is a hand-rolled SVG with no new dependency. A degraded map offers **Resync**.
- (P3) A **Prior PRs** accordion under the map lists earlier PRs that touched
  the same files.

## Non-goals

- No change to `src/vendor/ui` (no Collapsible/Alert added; native
  `<details>` and `role="status"` divs instead).
- No graph library, no zoom or pan.
- No hardcoded caller cap: a "showing first N" note appears only when the
  server sends `caller_limit`.
- No blast data on other tabs or in the trace drawer.

## Behaviour

1. The Overview tab renders `IntentCard` and `BlastRadiusCard` side by side
   (stacked when narrow), then the description.
2. `BlastRadiusCard` reads `useBlastRadius(prId)` (`GET /pulls/:id/blast`).
   The query runs once the PR detail is loaded (the page renders the tab only
   then), so `pr_files` are stored when the request is made.
3. Loading → a `Skeleton`. Error → `ErrorState` with **Retry** (refetch).
4. Ready:
   - Summary row: four stats with labels from `blast.stat.*` (symbols,
     callers, endpoints, cron/jobs), counted from the response.
   - Degraded (`degraded: true`) → a banner `role="status"` above the content
     with the human-readable `blast.reason.<reason>` text; (P3) a **Resync**
     button beside it.
   - No downstream callers (every `downstream[].callers` empty) and not
     degraded → `blast.noDownstream` with the changed-symbol count.
   - Otherwise one section per `downstream` entry, in server order: the
     symbol name, `blast.callerCount`, caller rows as `path:line`. With a repo
     full name each row is a link to
     `githubBlobUrl(repoFullName, headSha, file, line)` opening in a new tab
     (`target="_blank"`, `rel="noopener noreferrer"`); without it, plain text.
     Endpoint chips use an accent `Badge`, cron chips a warn `Badge`.
   - `caller_limit` present → a note "showing the first N callers".
5. (P3) Tree/Graph:
   - Tree: each symbol section is `<details>`; the first one is open.
   - A Tree/Graph toggle (`blast.view.*`). Graph: an SVG in three columns
     (changed symbol → caller functions → endpoints/crons), layout computed by
     a pure `graphLayout()` helper; a legend (`blast.legend.*`);
     `blast.graph.empty` when there is nothing to draw; the SVG has
     `role="img"` and `aria-label` = `blast.graph.ariaLabel`.
   - Resync: `useResyncRepoIntel(repoId)`; on success the blast query is
     invalidated and `blast.resyncStarted` is shown; on failure an inline
     `role="alert"` message.
6. (P3) Prior PRs: a `<details>` accordion below the map, closed by default.
   Opening it loads `usePriorPrs(prId)` (`GET /pulls/:id/prior`; the id is
   passed only once opened, so a closed accordion makes no GitHub-backed
   request). It shows a count badge once loaded and a list
   `#n title · author · date`, each linking to the PR on GitHub (built with
   `githubPrUrl(repoFullName, number)`), with its own loading, empty and error
   states.

## Changes

- Routes: `src/app/repos/[repoId]/pulls/[number]/page.tsx` passes `repoId`,
  `repoFullName` and `headSha` to `OverviewTab`.
- Components (under `…/[number]/_components/OverviewTab/`):
  - `OverviewTab` — props `repoId`, `repoFullName`, `headSha`; grid layout in
    `styles.ts`.
  - `_components/BlastRadiusCard/` — `BlastRadiusCard.tsx`, `constants.ts`,
    `helpers.ts` (+ `helpers.test.ts`), `styles.ts`, `index.ts`,
    `BlastRadiusCard.test.tsx`; sub-folders `_components/SymbolSection/`,
    (P3) `_components/BlastGraph/`, `_components/PriorPrs/`.
  - No `@devdigest/ui` additions.
- Hooks: `src/lib/hooks/blast.ts` — `useBlastRadius(prId)` →
  `GET /pulls/:id/blast`, `usePriorPrs(prId)` → `GET /pulls/:id/prior`; keys
  `queryKeys.blastRadius`, `queryKeys.priorPrs`; exported from the hooks
  barrel. `useResyncRepoIntel` also invalidates the blast queries (P3).
- Strings: `messages/en/blast.json` keeps `stat.*`, `view.*`, `callerCount`,
  `noDownstream`, `graph.*` and adds `title`, `loading`, `error`, `retry`,
  `degraded`, `capped`, `reason.*`, `resync`, `resyncStarted`,
  `resyncFailed`, `prior.*`, `legend.*`. `blast` is added to `MESSAGES` in
  `src/test/render.tsx`.
- Contracts: `BlastRadius` (with `degraded`, `reason`, `caller_limit`),
  `BlastDegradedReason`, `PriorEntry`, `PriorPrsResponse` from
  `@devdigest/shared`; the client copy must equal the server copy.

## Acceptance criteria

- [ ] The Overview tab shows the Intent and Blast radius cards side by side,
      the description below.
- [ ] The card shows the four summary stats, one section per symbol with its
      caller count, `path:line` caller links that open the GitHub line at the
      PR head in a new tab, endpoint chips and cron chips.
- [ ] A PR with no downstream callers shows `noDownstream`.
- [ ] A degraded map shows a `role="status"` banner with the readable reason.
- [ ] Loading shows a skeleton; an error shows `ErrorState` whose Retry
      refetches.
- [ ] `caller_limit` from the server produces the "first N callers" note; no
      `20` literal in client code.
- [ ] (P3) Sections collapse (`<details>`, first open); the Tree/Graph toggle
      switches to an SVG graph with a legend; Resync calls
      `POST /repos/:id/resync` and refetches the map.
- [ ] (P3) Prior PRs loads on open and lists `#n title · author · date` links,
      with loading, empty and error states.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` pass; e2e
      flow 02 still passes.

## Tests

| Criterion | Test |
|---|---|
| stats, caller label/href, has-downstream, reason key, capped, (P3) graph layout | `BlastRadiusCard/helpers.test.ts` (and `BlastGraph/helpers.test.ts`) |
| sections, links (href, target, rel), chips, noDownstream, degraded banner, skeleton, error + retry | `BlastRadiusCard/BlastRadiusCard.test.tsx` (`renderWithProviders` + `mockApi`) |
| (P3) toggle to graph, resync request | `BlastRadiusCard.test.tsx` |
| (P3) prior PRs: no request until opened, list, empty, error | `PriorPrs/PriorPrs.test.tsx` |
| layout change does not break PR detail | e2e flow `02-repo-pulls-detail` (unchanged, rerun) |

See [`TESTING.md`](../../TESTING.md).

## Related specs

- [server/specs/M4-blast-radius.md](../../server/specs/M4-blast-radius.md) — `GET /pulls/:id/blast`, `GET /pulls/:id/prior`, contracts.
- [mcp-server/specs/M4-blast-radius.md](../../mcp-server/specs/M4-blast-radius.md) — the same map for coding agents.
- [M3-intent-layer.md](M3-intent-layer.md) — the Intent card this one sits beside.
- Plan: [docs/plans/m4-blast-radius.md](../../docs/plans/m4-blast-radius.md).

## Open questions

- Prior PRs load only when the accordion is opened (saves up to ~55 GitHub
  calls per page view); the count badge therefore appears after the first
  open. Load eagerly instead if the badge must show on arrival.
- Resync is asynchronous (202 + job); the immediate refetch may still return
  the degraded map until the job finishes.
