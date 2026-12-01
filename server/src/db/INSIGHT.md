<!-- append-only: correct with a dated note, never overwrite -->
# server/src/db — Learnings

Governed by `/engineering-insights`. Sections defined in [engineering-insights-research.md](../../../engineering-insights-research.md).

## What Works (Patterns)

## What Doesn't Work (Mistakes / Antipatterns)

## Codebase Patterns & Tool / Library Notes (Context)

2026-11-29 · context · use `doublePrecision('cost_usd')` (not `numeric`) for USD cost columns — Drizzle maps `doublePrecision` to a JS `number` automatically; `numeric` returns a string and requires manual parsing · evidence: server/src/db/schema/runs.ts:21

## Decisions (with reasoning)

## Recurring Errors & Fixes

## Session Notes
<!-- newest on top; one dated block per wrap-up session -->

## Open Questions
