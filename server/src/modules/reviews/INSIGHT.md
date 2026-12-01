<!-- append-only: correct with a dated note, never overwrite -->
# modules/reviews — Learnings

Governed by `/engineering-insights`. Sections defined in [engineering-insights-research.md](../../../../engineering-insights-research.md).

## What Works (Patterns)

## What Doesn't Work (Mistakes / Antipatterns)

## Codebase Patterns & Tool / Library Notes (Context)

2026-11-29 · context · `ReviewRepository` (repository.ts) is a class facade that re-exposes every function from `run.repo.ts` — when adding a parameter to `completeAgentRun()`, BOTH the low-level function AND the facade method must be updated or TypeScript errors in `run-executor.ts` · evidence: server/src/modules/reviews/repository.ts:151

2026-11-29 · context · `RunTrace` is stored as a JSONB blob in `run_traces.trace`; `GET /runs/:id/trace` returns it verbatim — to expose a new field on the trace route it must be written into `RunTrace.stats` at run-completion time (run-executor.ts), not fetched separately from the DB row · evidence: server/src/modules/reviews/run-executor.ts:255

2026-11-29 · context · cost is computed synchronously via `container.priceBook.estimate(model, tokensIn, tokensOut)` — the method is sync by design (injected as a hook into the OpenRouter provider which cannot await); uses live-cached OpenRouter prices (6 h TTL) with a static-table fallback, no async needed in run-executor · evidence: server/src/platform/price-book.ts:34

## Decisions (with reasoning)

## Recurring Errors & Fixes

## Session Notes
<!-- newest on top; one dated block per wrap-up session -->

2026-11-29 · implemented cost display feature: added `cost_usd` to `completeAgentRun` values, computed via `priceBook.estimate()` after each settled run, written to both the `agent_runs` DB row and the `RunTrace.stats` JSONB doc; extended `RunSummary` contract with `cost_usd`

## Open Questions
