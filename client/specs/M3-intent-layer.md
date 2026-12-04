# M3 · Intent Layer (client) — implemented

Server side: `server/specs/M3-intent-layer.md`.

## Goal
Show the derived PR intent — what the PR is for, what is in and out of scope,
and its risk areas — on the PR page, so a reviewer can judge scope at a glance
and re-derive it when it is outdated.

## User-visible behaviour
PR page → Overview tab. An **INTENT** card sits above Description:

```
┌ ◎ INTENT ─────────────────────── [● medium 0.62] [↻ Re-derive] ┐
│ "Add rate limiting to public API endpoints to prevent abuse." │
│ ✓ IN SCOPE                    ✗ OUT OF SCOPE                   │
│ · Add middleware              · Authentication changes        │
│ ⚠ RISK AREAS [Auth surface touched] [New dependency: ioredis]  │
│ Sources: title · description · issue #12 · spec docs/rl.md     │
│          not fetched: notion.so/…                              │
│ openrouter/anthropic/claude-haiku-5.5 · $0.0006 · for a1b2c3d  │
└────────────────────────────────────────────────────────────────┘
```

- **Full**: confidence badge (`high` / `medium` / `low` + score), the intent
  sentence, in/out of scope lists, risk-area badges, used sources, sources that
  were not fetched / unreachable, and the model · cost · short head SHA footer.
  Cost renders `—` when unknown, never `$0.00`.
- **Low confidence**: banner "Inferred from branch & commits — no description,
  issue or spec. Treat as a weak hint."
- **Stale** (`stale: true`): chip "Outdated — head changed" next to Re-derive.
- **Empty**: "No intent yet — derived automatically on next review" and a
  **Derive intent** button.
- **Re-derive / Derive intent** call `POST /pulls/:id/intent/derive` with
  `{force: true}` and update the card.
- After a review run finishes, the intent query is invalidated (the run derives
  or reuses it).
- Settings → Models: "PR Review · Intent" defaults to `anthropic` /
  `anthropic/claude-haiku-5.5` (OpenRouter, live price) with the hint "a cheap, fast model is enough".

## Contract & data changes
- Both `vendor/shared` copies: `Intent` (nullish `risk_areas`, `confidence`,
  `confidence_score`, `sources`), `PrIntentRecord` (nullish `head_sha`,
  `stale`, `provider`, `model`, `tokens_in`, `tokens_out`, `cost_usd`,
  `derived_at`), `DeriveIntentInput`, `PromptAssembly.intent`, `FEATURE_MODELS`.
- `lib/feature-models.ts` mirror updated.
- `lib/hooks/keys.ts` → `prIntent`; `lib/hooks/intent.ts` → `usePrIntent`,
  `useDeriveIntent`, `useInvalidatePrIntent`.
- New `OverviewTab/_components/IntentCard/`; `OverviewTab` gets `prId` and
  `headSha`. Strings in `messages/en/prReview.json` → `intent`.

## Out of scope
- Editing the intent by hand.
- Showing intent outside the Overview tab.

## Acceptance
- [x] Full, low, stale and empty states; Re-derive / Derive call the mutation with `force` → `IntentCard.test.tsx`
- [x] `pnpm typecheck` · `pnpm test` green; new/changed files lint clean (repo-wide `pnpm lint` has pre-existing failures); shared drift check green
