# M4 — Blast Radius

Status: draft

## Goal
On a pull request's Overview tab the reviewer sees what else the diff can affect:
changed symbols, their callers as clickable `file:line` links to GitHub, and the
HTTP endpoints and crons behind them — without a model call.

## Scope
- A "Blast radius" card in the right column of the PR Brief grid (Overview tab),
  next to the Intent card. Server side: `server/specs/M4-blast-radius.md`.
- Data hooks in `src/lib/hooks/blast.ts`: `useBlastRadius(prId)`
  (`GET /pulls/:id/blast`), `usePriorPrs(prId)` (`GET /pulls/:id/history`),
  `useResyncBlast(repoId, prId)` (`POST /repos/:id/resync`, then poll
  `GET /repos/:id/index-state` until the index is rewritten, then refetch the map).
- Card content:
  - Summary row: symbols, callers (with the indirect count), endpoints, cron counts
    (from `stats`).
  - Tree / Graph toggle (hidden when there is nothing downstream).
  - Tree (default): one collapsible row per changed symbol (rank order, first one
    open) with "N callers"; under it callers as `file:line` links to
    `githubBlobUrl(repoFullName, ref ?? base branch, file, line)` plus the caller
    name; indirect callers (depth 2) nested under the caller they go through and
    marked "via …"; then endpoint chips and, on their own row, cron chips; a note when a
    symbol hit the server's caller cap; a line counting changed symbols without callers.
  - Graph: dependency-free SVG, changed symbols → direct callers → indirect callers
    → endpoints / crons, with
    a legend; caller nodes link to GitHub.
  - Empty states: "no downstream callers" and "no indexed symbols in the changed files".
  - Degraded: a separate "Index incomplete" badge with the reason and, unless
    repo-intel is turned off, a Resync button.
  - "Prior PRs touching these files": collapsible, count badge, rows with #number
    (link to the PR), title, author, merge date, overlapping files.
- All copy from `messages/en/blast.json`.

## Contracts
- `BlastRadiusResponse`, `BlastDegradedReason`, `PriorPrsResponse` from
  `@devdigest/shared` (type imports only).
- `GET /pulls/:id/blast`, `GET /pulls/:id/history`, `GET /repos/:id/index-state`,
  `POST /repos/:id/resync`.

## Acceptance criteria
- [ ] The Overview tab shows the Blast radius card with the summary counts.
- [ ] Every downstream symbol lists its callers (indirect ones nested under their
      `via` caller) as `file:line` links that open that
      line on GitHub, with endpoint chips beneath and crons on a separate row.
- [ ] Symbols are ordered by rank and collapse / expand.
- [ ] Tree / Graph switch renders the SVG graph.
- [ ] No downstream callers → explanatory text; degraded → badge with the reason;
      Resync triggers `POST /repos/:id/resync` and refetches when the index changes.
- [ ] Prior PRs accordion shows the count and the rows; GitHub unavailable shows a message.
- [ ] No hard-coded copy; `pnpm arch` green.

## Out of scope
- Editing or recomputing the index from the card beyond Resync.
- Persisting the Tree / Graph choice in the URL.
