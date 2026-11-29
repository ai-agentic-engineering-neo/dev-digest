# M3 — Intent Layer (client)

Status: built

## Problem

The server can derive and store a PR's intent (server spec), but the studio
shows nothing of it: a user cannot see what the reviewers were told the PR is
for, which sources it came from, how sure it is, or ask for a fresh one. The
run trace cannot show the intent block either.

## Goals

- An **Intent card** on the PR detail Overview tab: the intent, change type,
  in/out of scope, a confidence badge, the sources (with links where the
  server supplied one), when and with which model it was produced, its cost,
  a stale notice, and a Recompute button.
- The run trace drawer shows the intent block in Prompt assembly and the
  intent metadata (used / cached / confidence / tokens / cost).
- Settings → Feature Models keeps listing `review_intent` (already rendered
  from `FEATURE_MODELS`); its new default and description show without a code
  change there.
- Every string in `messages/en/intent.json` (card) and `messages/en/runs.json`
  (trace keys).

## Non-goals

- Editing the intent by hand.
- Showing intent on the PR list.
- A per-agent intent toggle.

## Behaviour

1. Overview tab, above the Description: `IntentCard` loads
   `GET /pulls/:id/intent` through `usePrIntent(prId)`.
   - Loading: a skeleton.
   - Error: an inline `ErrorState` with retry.
   - `intent: null`: empty state "No intent derived yet. It is derived
     automatically before the first review." and a "Derive now" button
     (same mutation as Recompute).
   - `status: ready`: change-type chip, confidence badge (`explicit` →
     "From linked docs/issues", `inferred` → "From the description", `weak` →
     "Inferred from indirect signals"), the intent paragraph, two lists (In
     scope / Out of scope; a list with no items is hidden), the sources list
     (label, a link when `url` is an `https://github.com/` URL, "not fetched"
     plus the note when `fetched` is false), a footer with model, relative
     time and cost (`RunCostBadge`-style formatting, total cost when it
     differs from the last call).
   - `status: failed`: a warning line with the stored error and the Recompute
     button; any previous intent text is not shown (the server keeps none).
   - `stale: true`: a notice "The PR changed since this intent was derived.
     It will be refreshed before the next review." next to Recompute.
2. Recompute: `useRecomputeIntent(prId)` posts
   `/pulls/:id/intent/recompute`, disables the button while pending, writes
   the response into the query cache, and shows a server error inline
   (`meta: { errorUi: "inline" }`), not as a toast.
3. When a review run settles (`useRefreshPrRuns` / `invalidatePrRuns`), the
   intent query is invalidated too, so a card that was empty shows the intent
   the review produced.
4. Trace drawer: when `trace.prompt_assembly.intent` is not null, a
   `PromptBlock` "Intent" with its own colour, placed after "Skills". When
   `trace.intent` is present, a Configuration row "Intent" shows e.g.
   "explicit · cached" or "inferred · 1 200→180 tokens · $0.0004", or
   "absent — <note>" / "failed — <note>". Traces stored before M3 have
   neither field and render as today.

## Changes

- Routes: none new; `src/app/repos/[repoId]/pulls/[number]/page.tsx` passes
  `prId` to `OverviewTab`.
- Components:
  - `_components/IntentCard/` (new): `IntentCard.tsx`, `constants.ts`
    (confidence → message key and colour token, change type → message key,
    `GITHUB_URL_PREFIX`), `helpers.ts` (`isSafeSourceUrl`, `sourceStateKey`,
    `showTotalCost`, `confidenceKey`), `styles.ts`, `index.ts`,
    `IntentCard.test.tsx`, `helpers.test.ts`.
  - `_components/OverviewTab/`: renders `IntentCard`; the hardcoded
    "Description" label it already has moves to a message key because the
    edit touches that line (see `frontend-architecture`).
  - `_components/RunTraceDrawer/`: `PROMPT_COLORS.intent`; `TraceBody` gets the
    intent `PromptBlock` and the Configuration row; formatting of the row in
    `RunTraceDrawer/helpers.ts` (`intentTraceSummary`).
  - No `@devdigest/ui` change: uses `Badge`/`Chip`, `SectionLabel`, `Button`,
    `Skeleton`, `ErrorState`, `EmptyState` from the barrel (verify names in
    `src/vendor/ui/README.md`).
- Hooks: `src/lib/hooks/intent.ts` (new) — `usePrIntent(prId)`,
  `useRecomputeIntent(prId)`; `queryKeys.prIntent(prId)` in
  `src/lib/hooks/query-keys.ts`; `invalidatePrRuns` also invalidates it.
- Strings: `messages/en/intent.json` (new namespace `intent`); trace keys
  `trace.prompt.intent`, `trace.config.intent`, `trace.intent.*` in
  `messages/en/runs.json`; `prReview` key for "Description".
- Contracts: `PrIntentResponse`, `PrIntentRecord`, `IntentSource`,
  `IntentConfidence`, `IntentChangeType`, `RunIntentTrace`,
  `PromptAssembly.intent` from `@devdigest/shared` (client copy identical to
  the server copy).

## Acceptance criteria

- [ ] The Overview tab shows the stored intent with confidence, scope lists
      and sources; a source link is rendered only for an `https://github.com/`
      URL.
- [ ] With no stored intent the card shows the empty state and "Derive now",
      which calls the recompute endpoint once.
- [ ] Recompute disables the button while pending and replaces the card's
      content with the response; an error shows inline.
- [ ] A failed record shows its error and Recompute; a stale record shows the
      stale notice.
- [ ] A run trace with an intent shows the Intent prompt block and the
      Configuration row; an older trace renders unchanged.
- [ ] No hardcoded user-facing English in the new or edited components.

## Tests

- `IntentCard/helpers.test.ts`: `isSafeSourceUrl` (https github accepted;
  `javascript:`, `http:`, other host refused), `sourceStateKey`,
  `showTotalCost`, `confidenceKey`.
- `IntentCard/IntentCard.test.tsx` (`renderWithProviders` + `mockApi`):
  ready record renders; empty state + Derive now posts once; failed record;
  recompute error inline.
- `RunTraceDrawer/RunTraceDrawer.test.tsx` (extend): intent block and row
  shown; absent for an old trace. `RunTraceDrawer/helpers.test.ts` (new or
  extended) for `intentTraceSummary`.
- e2e: `02-repo-pulls-detail` and `04-pr-findings` open the PR page; the card
  adds text but removes none, so no assertion should break. Seeded PR #482
  has no intent row, so the card shows the empty state; no LLM is called
  (the e2e stack has no key, and GET makes no call). `07-settings` asserts
  only the section title.

## Related specs

- [server/specs/M3-intent-layer.md](../../server/specs/M3-intent-layer.md)
- [reviewer-core/specs/M3-intent-layer.md](../../reviewer-core/specs/M3-intent-layer.md)

## Open questions

- Should the card sit on the Overview tab (proposed) or above the findings on
  the Findings tab, where reviewers read the agents' output?
