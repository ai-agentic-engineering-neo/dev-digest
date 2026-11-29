<!-- append-only: correct with a dated note, never overwrite -->
# client/src/app — Learnings

Governed by `/engineering-insights`. Sections defined in [engineering-insights-research.md](../../../engineering-insights-research.md).

## What Works (Patterns)

## What Doesn't Work (Mistakes / Antipatterns)

2026-11-29 · antipattern · shared contracts exist in TWO separate vendor trees: `server/src/vendor/shared/contracts/` AND `client/src/vendor/shared/contracts/` — adding a field to one without the other causes TypeScript errors only in the client build; both must be kept in sync manually · evidence: client/src/vendor/shared/contracts/trace.ts:60

## Codebase Patterns & Tool / Library Notes (Context)

2026-11-29 · context · `formatCost` could not be shared between `RunTraceDrawer/helpers.ts` and `pulls/helpers.ts` via a single import due to Next.js colocated component folder boundaries — the function is duplicated in both files; if refactoring to a shared util, place it in `client/src/lib/format.ts` · evidence: client/src/app/repos/[repoId]/pulls/helpers.ts:4

## Decisions (with reasoning)

## Recurring Errors & Fixes

## Session Notes
<!-- newest on top; one dated block per wrap-up session -->

2026-11-29 · implemented cost display: COST column on PR list (`PRRow`, `constants.ts`), tok·cost badge in `RunHistory` timeline, COST stat card in `TraceBody`; `formatCost` added to both `pulls/helpers.ts` and `RunTraceDrawer/helpers.ts`

## Open Questions
