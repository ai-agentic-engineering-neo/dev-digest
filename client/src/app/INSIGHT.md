<!-- append-only: correct with a dated note, never overwrite -->
# client/src/app — Learnings

Governed by `/engineering-insights`. Sections defined in [engineering-insights-research.md](../../../engineering-insights-research.md).

## What Works (Patterns)

## What Doesn't Work (Mistakes / Antipatterns)

2026-11-30 · mistake · `FindingRecord` uses snake_case field names (`start_line`, `end_line`) matching the DB columns — writing `f.startLine` in JSX compiles but is undefined at runtime; always check the Zod contract in `client/src/vendor/shared/contracts/findings.ts` before accessing finding fields · evidence: client/src/app/repos/[repoId]/pulls/[number]/_components/RunHistory/RunHistory.tsx:347

2026-11-30 · mistake · popup ref scoping: assigning `ref={popupRef}` to the popup div AND a separate trigger div means the second assignment silently overwrites the first — the outside-click handler then watches the wrong element; use ONE ref on the common ancestor container that wraps both trigger and popup · evidence: client/src/app/repos/[repoId]/pulls/[number]/_components/RunHistory/RunHistory.tsx:185

2026-11-29 · antipattern · shared contracts exist in TWO separate vendor trees: `server/src/vendor/shared/contracts/` AND `client/src/vendor/shared/contracts/` — adding a field to one without the other causes TypeScript errors only in the client build; both must be kept in sync manually · evidence: client/src/vendor/shared/contracts/trace.ts:60: `server/src/vendor/shared/contracts/` AND `client/src/vendor/shared/contracts/` — adding a field to one without the other causes TypeScript errors only in the client build; both must be kept in sync manually · evidence: client/src/vendor/shared/contracts/trace.ts:60

## Codebase Patterns & Tool / Library Notes (Context)

2026-11-30 · context · severity filter state lives INSIDE `FindingsPanel` (not in the accordion or page) — `visibleFindings()` in `helpers.ts` accepts an optional `Set<string>` to filter by severity after the existing `hideLow` pass; adding new filters goes in the same helper rather than duplicating logic in callers · evidence: client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/helpers.ts:1

2026-11-30 · context · `findingsByRunId` lookup is built in `FindingsTab` from `runs: ReviewRecord[]` (which carry full findings) and passed to `RunHistory` — `RunHistory` only receives `RunSummary[]` (counts only); never try to derive per-severity counts from `RunSummary` alone · evidence: client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsTab/FindingsTab.tsx:76

2026-11-30 · context · `RunSummary.test.tsx` fixture omits `cost_usd` (pre-existing) causing TS error because `cost_usd: z.number().nullable()` is not `.optional()` — always include `cost_usd: null` in `RunSummary` test fixtures · evidence: client/src/app/repos/[repoId]/pulls/[number]/_components/RunHistory/RunHistory.test.tsx:29

2026-11-29 · context · `formatCost` could not be shared between `RunTraceDrawer/helpers.ts` and `pulls/helpers.ts` via a single import due to Next.js colocated component folder boundaries — the function is duplicated in both files; if refactoring to a shared util, place it in `client/src/lib/format.ts` · evidence: client/src/app/repos/[repoId]/pulls/helpers.ts:4

## Decisions (with reasoning)

## Recurring Errors & Fixes

## Session Notes
<!-- newest on top; one dated block per wrap-up session -->

2026-11-30 · implemented findings severity feature: FINDINGS column added to PR list (backend severity counts in PrMeta, `constants.ts` GRID/COLUMN_KEYS, `PRRow` badges + per-severity popup via lazy `usePrReviews`); severity filter buttons added to `FindingsPanel` toolbar (multi-select, SEV token colors, selected/unselected opacity); `RunHistory` timeline rows now show `SeverityBadge compact` per severity instead of "X finding(s)" text, clicking each badge opens a popup filtered to that severity using `findingsByRunId` lookup from parent `FindingsTab`

2026-11-29 · implemented cost display: COST column on PR list (`PRRow`, `constants.ts`), tok·cost badge in `RunHistory` timeline, COST stat card in `TraceBody`; `formatCost` added to both `pulls/helpers.ts` and `RunTraceDrawer/helpers.ts`

## Open Questions
