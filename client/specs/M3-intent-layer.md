# M3 — Intent layer (client)

Status: approved 2026-11-30, implemented on `feat/m3-intent-layer` ·
API/contract counterpart: [server/specs/M3-intent-layer.md](../../server/specs/M3-intent-layer.md) (requirements R1–R7,
decisions D-A..D-D, data sources, API, observability)

## Goal
Show the PR's derived intent (what the PR is meant to change, and what it deliberately leaves alone) on the PR Overview
tab, before any review results, so a reviewer reads the scope first (R5). Let the user re-derive a stale intent, and
pick the classifier model in Settings separately from the review model (R6). Mark findings the engine tagged
out of scope.

## Scope
In: Intent card on the Overview tab, its loading/empty/error/stale states, the "Out of scope" chip on finding cards,
the Settings model filter for the classifier picker, the data hooks.
Out: see "Out of scope" below.

## 1. Intent card (`[number]/_components/OverviewTab/_components/IntentCard/`)
- `OverviewTab` renders a "PR brief" `SectionLabel` with `IntentCard` above the existing Description section.
  The card is shown whether or not the PR has a description.
- Data: `usePrIntent(prId)` → `GET /pulls/:id/intent` → `PrIntentResponse { intent, stale, current_head_sha }`.
- Content when `intent` is present:
  - quoted `summary`;
  - two lists, **IN SCOPE** (`in_scope`) and **OUT OF SCOPE** (`out_of_scope`); an empty list shows a muted dash;
  - confidence `Badge` (`high` / `medium` / `low`); the label → tone map is a local `Record<IntentConfidence, …>`
    (type-only import from `@devdigest/shared`, see client/INSIGHTS.md);
  - **Sources**: one row per source with kind (`IntentSourceKind`: `description`, `linked_issue`, `spec`, `plan`,
    `files`), ref and a status chip (`IntentSourceStatus`: `fetched` / `truncated` / `empty` / `unavailable`, with
    `reason` as tooltip when present);
  - **Missing context** warning listing `missing_context` items, only when the list is non-empty;
  - footer: model and derived time.
- Actions: "Re-derive" `Button` → `useDeriveIntent(prId).mutate({ force: true })`. It is a synchronous call that
  costs one cheap model call; the button shows a pending state and is disabled while the mutation runs.

## 2. States
| State | Condition | Shows |
|---|---|---|
| Loading | query pending | `Skeleton` in the card shape |
| Error | query failed | `ErrorState` with retry (refetch) |
| Empty | `intent === null` | "Derived automatically when a review starts" + "Derive now" button (`mutate({})`) |
| Fresh | `intent` and `stale === false` | full card, "Re-derive" available |
| Stale | `stale === true` | full card + Stale badge "derived for abc1234, head is def5678" (`intent.head_sha` vs `current_head_sha`, 7 chars) + "Re-derive" |
| Deriving | mutation pending | current content kept, button pending/disabled |
| Derive failed | mutation error | inline `ErrorState`/toast showing the API error-envelope message (AppError messages are fixed server-side strings); any other error falls back to the generic i18n text |

- After a review run completes (`page.tsx` `onRunDone`), invalidate `intentKeys.pr(prId)`: the run may have derived
  the intent automatically (R3).

## 3. Finding cards
- `FindingCard` shows an "Out of scope" `Chip` when `finding.scope === 'out'`. `scope` `in`, `null` or missing → no chip.
- What reaches the list is already decided by the server (D-A/D-B): security findings are never hidden, at most one
  collapsed out-of-scope serious finding is kept. The client does not filter by scope.

## 4. Settings → Feature models
- The `review_intent` picker ("PR Review · Intent") lists only models whose `ModelInfo.structured_output !== false`
  (unknown → shown). Other feature pickers are unchanged.
- Default model from `src/lib/feature-models.ts`: `openrouter` / `google/gemini-2.5-flash-lite` (D-D), mirrored from
  `FEATURE_MODELS` in `@devdigest/shared`.

## Data layer (`src/lib/hooks/intent.ts`)
- `intentKeys` factory: `all = ['intent']`, `pr(prId) = ['intent', 'pr', prId]`.
- `usePrIntent(prId)` (query) and `useDeriveIntent(prId)` (mutation; on success sets the query data for
  `intentKeys.pr(prId)`). Not re-exported from the `lib/hooks/index.ts` barrel.
- HTTP only through `src/lib/api.ts`.

## i18n (`messages/en/brief.json`)
New keys under `intent.*`: section label, summary/in-scope/out-of-scope headings, confidence labels, source kinds and
statuses, missing-context title, stale badge text (with `{derived}` / `{head}` placeholders), "Re-derive", "Derive now",
empty-state text, error text. "Out of scope" chip text in `prReview.json`. No hardcoded UI strings.

## Contracts
`Intent`, `IntentSource*`, `IntentConfidence` (`contracts/brief.ts`), `PrIntentRecord`, `PrIntentResponse`,
`DeriveIntentInput` (`contracts/review-api.ts`), `Finding.scope` (`contracts/findings.ts`),
`ModelInfo.structured_output` (`adapters.ts`) — mirrored in `src/vendor/shared`, identical to the server copy.
Type-only imports in client code.

## Tests
- `IntentCard.test.tsx`: fresh card (summary, both lists, confidence, sources with status, missing context), empty
  state + "Derive now" calls the mutation without `force`, stale badge text with short SHAs, "Re-derive" sends
  `force: true`, loading and error states. Hooks mocked by alias (`vi.mock("@/lib/hooks/intent")`).
- `IntentCard/helpers.test.ts`: short SHA, confidence tone, source status mapping.
- `FindingCard.test.tsx`: chip only when `scope === 'out'`.
- `SettingsModels` test: `review_intent` hides `structured_output: false`, keeps `true` and unknown; other features
  see all models.
- e2e: `e2e/specs/10-pr-intent.flow.json` against the seeded PR #482 intent (one source unavailable); no clicks that
  trigger model calls.

## Out of scope
Smart Diff, Blast Radius and the full PR Brief; an Intent section in `RunTraceDrawer`; intent cost in the PR list
total; intent on the Findings tab (beyond the chip); a client-side scope filter or toggle; background re-derive on
polling.
