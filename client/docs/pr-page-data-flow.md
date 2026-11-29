# PR page data flow

How `/repos/:repoId/pulls/:number` loads its data and the PR intent, tracks live runs, and renders
the Agent runs tab down to each finding card. The route map is in [`../README.md`](../README.md). The server
side of runs and events: [`../../server/docs/run-events-and-trace.md`](../../server/docs/run-events-and-trace.md).

Paths below are shortened: `PR/` = `client/src/app/repos/[repoId]/pulls/[number]/`.

## Queries the page owns

```mermaid
flowchart TD
  URL["/repos/:repoId/pulls/:number ?tab ?trace"] --> PULLS["usePulls(repoId) → GET /repos/:id/pulls"]
  PULLS -->|"number → uuid"| PRID["prId"]
  PRID --> DET["usePullDetail → GET /pulls/:id"]
  DET -->|"loaded or refreshed"| INT["usePrIntent → GET /pulls/:id/intent"]
  INT -->|"intent is null"| ENS["useEnsureIntent → POST /pulls/:id/intent"]
  PRID --> REV["usePrReviews → GET /pulls/:id/reviews  ['reviews', prId]"]
  PRID --> ACT["usePrActiveRuns → /runs/active  (poll 4s while non-empty)"]
  PRID --> RUNS["usePrRuns → /runs  (poll 4s while any running)"]
  ACT -->|"liveRunIds"| RS["RunStatus → useRunEvents (SSE per run)"]
  REV --> FT["FindingsTab"]
  RUNS --> FT
  RS -->|"stream closed → onRunDone"| INV["invalidate active + runs + intent, refetch reviews"]
```

- **The route is keyed by PR number, the API by uuid.** The page finds the uuid in the cached PR
  list before any PR request: `client/src/app/repos/[repoId]/pulls/[number]/page.tsx:36` (`usePulls`).
  Until the list loads, every PR hook is disabled (`enabled: !!prId`).
- **Live runs come from the server, not from local state.** `usePrActiveRuns` asks for rows with
  `status='running'` and polls every 4 s only while the list is non-empty, so live tracking
  survives reloads and navigation: `client/src/lib/hooks/reviews.ts:28` (`usePrActiveRuns`).
- `usePrRuns` is the full run history (done, failed, cancelled), polling only while one is
  running: `client/src/lib/hooks/reviews.ts:40` (`usePrRuns`).
- `usePrReviews` is the persisted reviews with their findings, newest first. It does **not** poll:
  `client/src/lib/hooks/reviews.ts:51` (`usePrReviews`).
- Tab and trace drawer state live in the URL: `?tab=overview|findings|diff` and `?trace=<runId>`,
  written with `router.replace`: `client/src/app/repos/[repoId]/pulls/[number]/page.tsx:71` (`tab`).

## PR intent

The page, not the Overview tab, mounts `useIntentState`, so a missing intent is computed on any
tab; the state goes to `OverviewTab` and its `IntentCard`:
`client/src/app/repos/[repoId]/pulls/[number]/page.tsx:48` (`useIntentState`),
`client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/OverviewTab.tsx:16`
(`OverviewTab`). All hooks are in `client/src/lib/hooks/intent.ts`. The types and the server rules
are in [`../../server/specs/m3-intent.md`](../../server/specs/m3-intent.md).

- **Read.** `usePrIntent` is enabled once the PR detail has data, has `staleTime: 0`, and is
  invalidated after every later refresh of the PR detail, which is how the `stale` mark arrives.
  The previous answer stays on screen meanwhile: `client/src/lib/hooks/intent.ts:35`
  (`usePrIntent`). Key: `['pr-intent', prId]`.
- **A failed read** raises no toast (`meta.silent`): `client/src/lib/hooks/intent.ts:43` (`silent`).
  With no earlier answer the card shows the error with a Retry button. If a background re-read
  fails, the previous answer stays on screen and no message appears:
  `client/src/lib/hooks/intent.ts:112` (`error`).
- **First computation.** `useEnsureIntent` is a query under its own key
  `['pr-intent-ensure', prId]`, so invalidating the stored intent never starts a computation. It is
  enabled only when a GET made after mount answered `intent: null` and the PR detail is not
  fetching: `client/src/lib/hooks/intent.ts:103` (`useIntentState`).
- **One attempt per page opening.** `retry: false`, `staleTime: Infinity`, disabled after an error
  until the card's Retry button calls `refetch`; `gcTime: 0` drops it with the page, so the next
  opening tries again: `client/src/lib/hooks/intent.ts:61` (`useEnsureIntent`).
- **No toast** for that attempt either (`meta.silent`): `client/src/lib/providers.tsx:36`
  (`onError`).
- **Recompute.** `useRecomputeIntent` is a mutation; its pending state and error are read from the
  mutation cache, so they survive a tab switch: `client/src/lib/hooks/intent.ts:83`
  (`useRecomputeIntent`). A stale intent is not recomputed by viewing.
- A computed or recomputed answer cancels the running GET and is written into
  `['pr-intent', prId]`: `client/src/lib/hooks/intent.ts:24` (`storeIntent`).
- The card renders model- and author-derived text as plain text, and sources never become links:
  `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/IntentCard/IntentCard.tsx:183`
  (`SourceList`).
- The run trace drawer shows `prompt_assembly.intent` as its own prompt block:
  `client/src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/_components/TraceBody/TraceBody.tsx:91`
  (`PromptBlock`).

## Live progress: SSE only where a log is shown

`useRunEvents(runIds)` opens one `EventSource` per run, accumulates `RunEvent`s, and sets
`running = false` when every stream has closed: `client/src/lib/hooks/reviews.ts:168` (`useRunEvents`).

- It listens to both the default message and the named `info | tool | result | error` events.
- An `error` event raises a toast, since agent failures never surface as a query error:
  `client/src/lib/hooks/reviews.ts:189` (`notify.error`).
- Only two components use it: `RunStatus` (Live review box) and `RunTraceDrawer`.
  `client/src/app/repos/[repoId]/pulls/[number]/_components/RunStatus/RunStatus.tsx:21` (`useRunEvents`).

When the streams close, `RunStatus` calls `onDone` once
(`client/src/app/repos/[repoId]/pulls/[number]/_components/RunStatus/RunStatus.tsx:22`, `wasRunning`).
The page then invalidates active runs, run history and the stored intent (a run may have computed or
refreshed it) and refetches reviews:
`client/src/app/repos/[repoId]/pulls/[number]/page.tsx:167` (`onRunDone`). That refetch is what
makes a new review accordion appear. `RunStatus` is rendered on the Agent runs tab, so `onRunDone`
fires only while that tab is open.

## Starting a run

`useRunReview` posts `{ agentId }` or `{ all: true }`. On success it invalidates `reviews`
immediately, before any run has finished, so this refetch usually returns nothing new:
`client/src/lib/hooks/reviews.ts:124` (`useRunReview`). The header's `onRunsStarted` invalidates
the active-runs query, which is what brings in the new `liveRunIds`:
`client/src/app/repos/[repoId]/pulls/[number]/page.tsx:144` (`onRunsStarted`).

## Component chain on the Agent runs tab

```text
page.tsx
└─ FindingsTab            live box (RunStatus) · Timeline (RunHistory) · Review runs list
   └─ ReviewRunAccordion  one per review, newest first; first one open
      ├─ VerdictBanner    verdict, summary, score, cost from the matching run
      └─ FindingsPanel    SeverityCounters + hide-low toggle + FindingCard list
```

- `FindingsTab` renders one accordion per **review**, not per run. It finds the run behind each
  review by `review.run_id` to get cost and tokens: `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsTab/FindingsTab.tsx:167` (`run`).
  A review with no `run_id` (the seed) has no cost line.
- Clicking an agent in the Timeline sets `{ runId, n }`, and the matching accordion opens and
  scrolls into view. The nonce makes a second click on the same run work:
  `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsTab/FindingsTab.tsx:69` (`target`).
- The accordion's blocker count is the matching run's server-side `blockers`:
  `client/src/app/repos/[repoId]/pulls/[number]/_components/ReviewRunAccordion/ReviewRunAccordion.tsx:54` (`blockers`).
  Only when that value is missing does the client count CRITICAL, not dismissed findings:
  `client/src/app/repos/[repoId]/pulls/[number]/_components/ReviewRunAccordion/helpers.ts:4` (`countBlockers`).
  The fallback can differ from `agent_runs.blockers`, which uses the agent's `ci_fail_on`.

## Filters inside one run

`FindingsPanel` holds `hideLow`, `severity` and `focusIdx` per run:
`client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/FindingsPanel.tsx:29` (`hideLow`).

1. `visibleFindings` drops confidence below `LOW_CONFIDENCE_THRESHOLD = 0.65` when `hideLow` is
   on, then sorts by severity: `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/helpers.ts:7` (`visibleFindings`).
2. `countBySeverity` counts that list, so a counter equals the cards shown when it is clicked.
   Unknown levels such as a legacy `INFO` are ignored:
   `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/helpers.ts:24` (`countBySeverity`).
3. `filterBySeverity` applies the active level; clicking the active counter clears it:
   `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/FindingsPanel.tsx:39` (`toggleSeverity`).
4. The list container is keyed by `` `${severity ?? "all"}:${hideLow}` ``, so cards remount and the first card
   opens again after any filter change: `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/FindingsPanel.tsx:80` (`key`).

Keyboard: `j`/`k` move focus, `a`/`d` accept or dismiss the focused card, ignored inside inputs:
`client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/FindingsPanel.tsx:55` (`handler`).

## Mutations and what they refresh

| Hook | Request | Invalidates |
|---|---|---|
| `useFindingAction` | `POST /findings/:id/accept` or `/dismiss` | `['reviews', prId]` |
| `useDeleteReview` | `DELETE /reviews/:id` | `['reviews', prId]` |
| `useDeleteRun` | `DELETE /runs/:id` | `['pr-runs', prId]`, `['reviews', prId]` |
| `useCancelRun` | `POST /runs/:id/cancel` | nothing; the closing stream triggers `onRunDone` |
| `useRecomputeIntent` | `POST /pulls/:id/intent/recompute` | nothing; writes the answer into `['pr-intent', prId]` |

A failed mutation also raises the global toast (`client/src/lib/providers.tsx:42`, `onError`), so a
failed recompute shows both the toast and the card's message.

Source: `client/src/lib/hooks/reviews.ts:139` (`useFindingAction`),
`client/src/lib/hooks/reviews.ts:60` (`useDeleteRun`).

## Pitfalls

- None of these mutations invalidates the PR list query, so the list's SCORE, COST and FINDINGS
  update only on its 60 s refetch.
- Do not add a severity level in one place only: `SEVERITY_LEVELS` is derived from
  `SEVERITY_RANK`, which has a compile-time exhaustiveness check against `Severity`:
  `client/src/lib/severity.ts:9` (`SEVERITY_RANK`).
