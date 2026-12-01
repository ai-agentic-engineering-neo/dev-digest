<!-- append-only: correct with a dated note, never overwrite -->
# modules/pulls — Learnings

Governed by `/engineering-insights`. Sections defined in [engineering-insights-research.md](../../../../engineering-insights-research.md).

## What Works (Patterns)

2026-11-30 · pattern · to add per-severity finding counts to `GET /repos/:id/pulls`, query the latest review per PR first (get review IDs), then batch-query `findings GROUP BY review_id, severity` with `inArray` — two extra queries for the whole list, not N per PR · evidence: server/src/modules/pulls/routes.ts:118

## What Doesn't Work (Mistakes / Antipatterns)

## Codebase Patterns & Tool / Library Notes (Context)

2026-11-30 · context · `GET /repos/:id/pulls` previously excluded per-severity findings intentionally ("findings live on the PR detail page" — comment now removed); the decision was reversed to support the FINDINGS column on the PR list; severity counts are computed from the latest `kind='review'` review per PR · evidence: server/src/modules/pulls/routes.ts:118

2026-11-30 · context · `sql<number>\`COUNT(*)::int\`` is the correct Drizzle pattern for a typed integer aggregate — without the `::int` cast, Postgres returns a bigint string that breaks the `number` type annotation · evidence: server/src/modules/pulls/routes.ts:155

## Decisions (with reasoning)

2026-11-30 · decision · severity counts on the PR list come from the LATEST review only (not aggregated across all runs) to match the stated requirement ("single run") and to avoid overcounting when multiple agents review the same PR

## Recurring Errors & Fixes

## Session Notes
<!-- newest on top; one dated block per wrap-up session -->

2026-11-30 · added severity count fields (`findings_critical`, `findings_warning`, `findings_suggestion`) to `GET /repos/:id/pulls` response; refactored `latestReviewByPr` to also store `reviewId` so a second `inArray` query on `findings` can be made without an N+1

## Open Questions
