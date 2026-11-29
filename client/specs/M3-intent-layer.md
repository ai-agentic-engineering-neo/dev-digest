# M3 — Intent Layer (client)

Status: built — base feature (PR #11) and follow-up "card matches the
design + risk-area chips" (plan
[`docs/plans/m3-intent-card-risks.md`](../../docs/plans/m3-intent-card-risks.md))
built. Items marked **(follow-up)** describe it and replace the
earlier layout where they differ.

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
### Card layout (follow-up)

The card follows the PR-page design (Intent card next to Blast Radius; Blast
Radius itself is out of scope, so the card keeps the full Overview width).
Order, top to bottom — the design's parts first, the extra M3 parts compact
below them:

```
┌ Card ───────────────────────────────────────────────────────┐
│ ◎ INTENT                       [Feature] [From linked docs]  │ header: SectionLabel inside the card,
│                                                              │   meta badges in its `right` slot
│ “Add rate limiting to public API endpoints to prevent        │ quoted italic intent
│  abuse from unauthenticated clients.”                        │
│ ✓ IN SCOPE                     ✕ OUT OF SCOPE                │ two columns (wrap to one when narrow)
│ · Add middleware for limiting  · Authentication changes      │
│ · Apply to /api/public/*       · Adding new endpoints        │
│ ──────────────────────────────────────────────────────────── │ divider
│ ⚠ RISK AREAS                                                 │
│ [🛡 Auth surface touched] [📦 New dependency: ioredis]         │ chips, icon by kind
│ [⚡ Adds Redis round-trip per request]                         │
│ ──────────────────────────────────────────────────────────── │ divider
│ ⓘ The PR changed since this intent was derived. …            │ stale notice (only when stale)
│ ▸ Sources (5)                                                │ <details>, closed by default
│ gpt-4.1-mini · 3 h ago · $0.0004            [↻ Recompute]    │ footer
└──────────────────────────────────────────────────────────────┘
```

- Header: `SectionLabel icon="Target"` rendered **inside** the `Card` in every
  state (loading, error, empty, failed, ready). In the ready state its `right`
  slot holds the change-type `Badge` and the confidence `Badge` (unchanged
  colours and texts).
- Intent: one paragraph, italic, wrapped in typographic quotes through the
  message `intent.card.quoted` (`“{text}”`), not literal quotes in JSX.
- Scope: a two-column grid (`repeat(auto-fit, minmax(220px, 1fr))`). Each
  column has an uppercase heading with an icon — In scope: `Check` in
  `var(--ok)` with the heading text in `var(--ok)`; Out of scope: `X` in
  `var(--text-muted)`. Items are a list with a small dot bullet (a styled
  `span`, no glyph text). When one list is empty its column shows a muted
  "None stated"; when both are empty the scope block is hidden.
- Divider, then **Risk areas** when `risk_areas` is non-empty: a heading with
  `AlertTriangle` and one chip per item, as a `<ul>` of `<li>` chips
  (non-interactive, so not the `Chip` button). Chip = coloured icon by kind +
  label in `var(--text-secondary)`, `1px solid var(--border)`, radius 6,
  transparent background; `title` = the kind name and the cited paths. The icon
  is `aria-hidden`; the chip's text is the label. Kind → icon / colour:
  `security` Shield / `var(--crit)`, `dependency` Boxes / `var(--warn)`,
  `performance` Zap / `var(--info)`, `data` Database / `var(--warn)`,
  `api_contract` Globe / `var(--accent-text)`, `config` Wrench / `var(--info)`,
  `other` AlertTriangle / `var(--text-muted)`. When `risk_areas` is empty the
  heading, chips and their divider are hidden (old `intent-v1` records have
  none until reclassified).
- Below a divider, the extras: the stale notice (unchanged text), the sources
  list inside a native `<details>` whose `<summary>` reads "Sources (N)"
  (closed by default; content and the github-only link rule unchanged), and
  the footer (model · relative time · cost · total, unchanged) with Recompute
  on the right.
- Failed / empty / error / loading states keep their content; only the header
  moves inside the card.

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
- **(follow-up)** `_components/IntentCard/`: `IntentCard.tsx` (header inside
  the card), `_components/ReadyBody/ReadyBody.tsx` (new order, scope columns,
  `<details>` sources), new `_components/RiskAreas/` (`RiskAreas.tsx`,
  `index.ts`), `constants.ts` (`RISK_KIND_STYLE: Record<IntentRiskKind, {
  icon: IconName; color: string }>`), `helpers.ts` (`riskKindKey`,
  `riskTitlePaths`, `hasScope`), `styles.ts` (quote, scope grid, column
  heading, bullet, divider, chip, chip list, details/summary). No
  `@devdigest/ui` change: `Card`, `SectionLabel`, `Badge`, `Button`, `Icon`,
  `EmptyState`, `ErrorState`, `Skeleton` from the barrel. Strings:
  `intent.card.quoted`, `intent.card.riskAreas`, `intent.card.noneStated`,
  `intent.card.sourcesCount`, `intent.riskKind.*`.
- Hooks: `src/lib/hooks/intent.ts` (new) — `usePrIntent(prId)`,
  `useRecomputeIntent(prId)`; `queryKeys.prIntent(prId)` in
  `src/lib/hooks/query-keys.ts`; `invalidatePrRuns` also invalidates it.
- Strings: `messages/en/intent.json` (new namespace `intent`); trace keys
  `trace.prompt.intent`, `trace.config.intent`, `trace.intent.*` in
  `messages/en/runs.json`; `prReview` key for "Description".
- Contracts: `PrIntentResponse`, `PrIntentRecord`, `IntentSource`,
  `IntentConfidence`, `IntentChangeType`, `RunIntentTrace`,
  `PromptAssembly.intent` from `@devdigest/shared` (client copy identical to
  the server copy). **(follow-up)** plus `IntentRiskKind`, `IntentRiskArea`
  and `PrIntentRecord.risk_areas` (see the server spec).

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
- [ ] **(follow-up)** A ready record renders, in this order: the "Intent"
      header with the change-type and confidence badges, the quoted intent,
      In scope / Out of scope side by side, the risk-area chips (one per
      `risk_areas` item, label visible, kind and paths in the `title`), then
      stale notice, collapsed "Sources (N)" and the footer with Recompute.
- [ ] **(follow-up)** A record with `risk_areas: []` shows no Risk areas
      heading; a record with one empty scope list shows "None stated" in that
      column.
- [ ] **(follow-up)** Opening "Sources (N)" shows the same sources and
      github-only links as before.
- [ ] **(follow-up)** Colours come from CSS variables only; no
      `src/vendor/ui` file changes.

## Tests

- `IntentCard/helpers.test.ts`: `isSafeSourceUrl` (https github accepted;
  `javascript:`, `http:`, other host refused), `sourceStateKey`,
  `showTotalCost`, `confidenceKey`.
- `IntentCard/IntentCard.test.tsx` (`renderWithProviders` + `mockApi`):
  ready record renders; empty state + Derive now posts once; failed record;
  recompute error inline.
- **(follow-up)** `IntentCard/helpers.test.ts`: `riskKindKey`,
  `riskTitlePaths`, `hasScope`. `IntentCard/IntentCard.test.tsx`: the ready
  test asserts the risk chips and "None stated", opens "Sources" before
  asserting the links; a record with `risk_areas: []` has no Risk areas
  heading. The trace drawer needs no change (the prompt block shows whatever
  section the server rendered).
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
