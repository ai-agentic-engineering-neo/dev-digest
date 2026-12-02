# M3 — Intent Layer (client)

**Status:** in progress: implemented in the working tree, not committed; not checked in a browser or against a real
API, GitHub or model · server side: `server/specs/m3-intent.md`

## Goal
The PR Overview tab shows why the change was made: an INTENT card with the intent, its scope, how reliable it is
and which sources it rests on. It appears on the first opening of a PR and says when it is outdated.

## Scope
In: intent hooks, silent queries in the providers, `IntentCard`, `OverviewTab` and PR page wiring, the intent
block of the run trace, strings, the `review_intent` default in `lib/feature-models.ts`, tests.
Out: Smart Diff, Risk Areas, Blast radius, Prior PRs; computing intent from the PR list; automatic recompute of
a stale intent; an e2e scenario. The full list is in the server spec.

## Decisions
- A PR without an intent gets one automatically on its first opening.
- A stored intent is only shown: opening the PR calls no model. If the PR changed since, the old intent stays,
  marked as outdated, with a message and a recompute button. While viewing, only that button recomputes it.

## Where it is implemented
- Hooks: `client/src/lib/hooks/intent.ts:103` (`useIntentState`).
- Card: `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/_components/IntentCard/IntentCard.tsx:21`
  (`IntentCard`), placed by `OverviewTab` above the Description.
- Page wiring: `client/src/app/repos/[repoId]/pulls/[number]/page.tsx:48` (`useIntentState`).

How the page loads the intent today: `client/docs/pr-page-data-flow.md`.

## Contract
Types come from `@devdigest/shared` with `import type` only. Record fields, `sources[]`, confidence rules,
staleness and error codes are defined in `server/specs/m3-intent.md`.

| Route | Response | Client use |
|---|---|---|
| `GET /pulls/:id/intent` | `PrIntentResponse` (`intent` or `null`, with `stale`) | read; computes nothing |
| `POST /pulls/:id/intent` | `PrIntentResponse` | automatic first computation; limit 60 per minute |
| `POST /pulls/:id/intent/recompute` | `PrIntentResponse` | the button; limit 5 per minute |

Error codes: `not_found`, `config_error`, `intent_extraction_failed`, `rate_limited`.

The client copy of `vendor/shared` gets the same contract changes as the server copy.

## Design

### Viewing a PR

```mermaid
sequenceDiagram
  participant UI as Client PR page
  participant API as API
  participant M as GitHub and review_intent model
  UI->>API: GET /pulls/:id (stores title, head SHA, branch, body, commits, files)
  UI->>API: GET /pulls/:id/intent
  API-->>UI: stored intent with stale, or null (no network or model)
  alt no intent yet
    UI->>API: POST /pulls/:id/intent
    API->>M: read linked sources, then classify
    M-->>API: extraction result
    API-->>UI: new intent, stored in pr_intent
  else intent exists and is current
    UI->>UI: show it, call nothing
  else intent exists and is stale
    UI->>UI: show the old one, the change message and the button
    opt user presses the button
      UI->>API: POST /pulls/:id/intent/recompute
      API->>M: read linked sources, then classify
      M-->>API: extraction result
      API-->>UI: new intent, mark removed
    end
  end
```

### Hooks (`lib/hooks/intent.ts`)
- `intentKeys.detail(prId)`, plus separate `ensure` and `recompute` keys.
- `usePrIntent(prId, prUpdatedAt)` → GET. Enabled after the PR data loaded, `staleTime: 0`, refetched after every
  refresh of the PR data so the stale mark appears in time; the previous answer stays on screen meanwhile.
  `meta: { silent: true }`: a failed first read shows in the card with «Retry»; if a later re-read fails, the
  previous answer stays on screen without any message.
- `useEnsureIntent(prId, enabled)`: the first computation, written as a query (not an effect with a mutation):
  key by `prId`; `retry: false`, `staleTime: Infinity`, `gcTime: 0`, `meta: { silent: true }`; disabled after an
  error until Retry. The result is written to `intentKeys.detail(prId)`.
- `useRecomputeIntent(prId)` → POST `…/recompute`, stores the result with `setQueryData`.
- `useIntentState(prId, { updatedAt, isFetching })` joins them. It enables the computation only when a GET made
  after mount answered `intent: null` (not while stale, not before the answer) and the PR data is not fetching.
- At most one automatic attempt per page opening, no retries. An error shows in the card with a «Retry» button,
  without a toast; while there is no intent, the next opening tries again.

### Providers (`lib/providers.tsx`)
`QueryCache.onError` shows no toast for queries with `meta.silent`; other queries still toast network and 5xx
errors. Both intent queries, the GET and the automatic computation, are silent. A failed recompute, being a
mutation, toasts in addition to the card's message.

### Page (`page.tsx`)
The automatic-computation hooks are called in `page.tsx`, so the computation starts on any tab; the state is
passed to `OverviewTab` together with `prId`. `onRunDone` also invalidates `["pr-intent", prId]`; it fires only
while the Agent runs tab, which renders the live run status, is open.

### Card (`OverviewTab/_components/IntentCard/`)
Files: `IntentCard.tsx`, `helpers.ts` (grouping of `sources` into used / missing / not fetched, the confidence
reason key), `styles.ts`, `index.ts`, tests. It stands above the Description and uses `Card`, `Badge`,
`SectionLabel` and `Button` of `@devdigest/ui`, styled through its CSS variables.

Content:
- title INTENT, the intent as an italic quote;
- columns «In scope» (check mark) and «Out of scope» (cross, muted items);
- confidence badge with its reason: what was used and what is missing;
- the source list as text or `Badge`, never `<a>`; an unreadable linked document or ticket is named with the
  reason;
- conflicts between sources;
- Recompute button whenever an intent is shown: next to the change message when stale, below the sources
  otherwise;
- footer with the tokens and cost of the intent call (`cost_usd: null` means unknown cost, not zero).

All model-derived text is rendered as plain text: no Markdown, links or images.

When confidence is `low` and no `doc`, `issue` or `description` source is `used`, the card says the intent was
inferred from indirect data and lists the used sources
(`OverviewTab/_components/IntentCard/helpers.ts:54`, `isInferredFromIndirectData`). Scope columns may be empty.

The statuses are enough for this: the server gives `description` status `used` only when it is substantive, and
`empty` otherwise (the short text still goes to the model).

| State | What the card shows |
|---|---|
| first computation | progress indicator |
| ready | the content above |
| stale | the stored intent, an «outdated» badge, «Changes were made to this pull request after the intent was created.» and the recompute button next to it |
| recomputing | the old intent, the button busy |
| first computation failed | error with «Retry» |
| recompute failed | the old intent and the mark stay, with a message (its own text for 429) |
| first read of the stored intent failed | error with «Retry», which reads again; no toast |
| re-reading it failed | the previous answer stays, no message and no toast |
| empty | the PR data is not there; the page shows its own error screen when the PR fails to load, so this is the card's own fallback |

After a successful recompute the stale mark disappears.

### Run trace
`TraceBody` gets a `PromptBlock` for `prompt_assembly.intent`, label key `runs.trace.prompt.intent`, color
`PROMPT_COLORS.intent`. Run log lines about intent are defined in the server spec.

### Strings
- `messages/en/brief.json`, `intentCard.*`: `title`, `inScope`, `outOfScope`, `none`, `confidence.*`,
  `reason.*`, `source.*`, `status.*`, `group.*`, `truncated`, `stale`, `staleNotice`, `recompute`, `recomputing`,
  `retry`, `computing`, `empty`, `emptyHint`, `error`, `rateLimited`, `conflicts`, `footer`.
- `messages/en/runs.json`: `trace.prompt.intent`.

### Settings default
`review_intent` in `lib/feature-models.ts` → `openrouter` / `deepseek/deepseek-v4-flash`, matching both copies
of the shared registry.

## Acceptance
From `client/`: `pnpm typecheck`, `pnpm test` (including `src/lib/shared-imports.test.ts`) and
`pnpm test src/lib/architecture.test.ts` green. The test files below exist; this spec records no result of running
them. The UI has not been checked in a browser.

| Test | Checks |
|---|---|
| `IntentCard.test.tsx` (fetch mocked) | quote, columns, badge and reason, sources without `<a>`; progress and error with «Retry»; stale: old intent, mark, change message, button → exactly one POST `…/recompute`; failed recompute keeps the old intent; message on 429; indirect-data note and empty columns at `low` |
| `helpers.test.ts` | grouping of sources |
| `intent.test.tsx` (hooks) | no intent → exactly one POST; fresh → none; stale → none until the button; GET pending → none; refetch after a PR data refresh → none; failed read (5xx, network) → card error only, no toast; failed computation → no retry, no toast |

Full text of the criteria: the AC table in the server spec.

| Criterion | Client check |
|---|---|
| AC-4 | the registry default in `lib/feature-models.ts` |
| AC-5 | intent block in the run trace |
| AC-8 | card content, states, plain text, no clickable sources |
| AC-9 | tokens and cost in the card footer |
| AC-11 | indirect-data note, empty scope columns |
| AC-12 | an unreadable linked document or ticket is named with the reason |
| AC-13 | hook tests: one automatic POST only for a missing intent, on any tab, no retry, no toast |
| AC-14 | stale mark, message, button; old intent kept during and after a failed recompute |
