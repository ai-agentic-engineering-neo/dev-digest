# client/ — Engineering Insights

- Read before working in this module; entries are high-confidence guidance.
- Append-only via `.claude/skills/engineering-insights` — add entries at the end of the matching section; never edit or delete existing lines.

## What Works
<!-- - **YYYY-MM-DD** — <approach that proved itself> → <when to use it>. Evidence: `path/file.ts` (`symbol`). -->

## What Doesn't Work
<!-- - **YYYY-MM-DD** — <dead end or antipattern> → <what to do instead>. Evidence: `path/file.ts` (`symbol`). -->
- **2026-12-13** — Choosing decimals or units from the raw value before `toFixed` rounds → gives fake zeros and the wrong precision at boundaries ($0.00004 → "$0.0000", $0.9999 → "$1.000", 999,950 tokens → "1000.0K"). Round first, then choose decimals or unit from the rounded value, and give non-zero values below the smallest step a floor like "<$0.0001". Test the boundary values. Evidence: `src/lib/format-cost.ts` (`formatUsd`, `formatTokenCount`).

## Codebase Patterns
<!-- - **YYYY-MM-DD** — <convention or design decision not visible from one file>. Evidence: `path/file.ts` (`symbol`). -->
- **2026-12-13** — Cost/token display anywhere in the UI → use `RunCostBadge` from `@/components/run-cost-badge`, or the formatters `formatUsd` / `formatTokenCount` / `formatTokenFlow` from `@/lib/format-cost` (missing → "—" via `NO_VALUE`, genuine 0 → "$0.00"); don't add per-screen formatters. Shared non-component code goes in `src/lib/` as a topic-named file; `helpers.ts` is only for functions used by one component or feature folder. On PR detail, `usePrRuns` is called once in `page.tsx` and passed down as the `prRuns` prop; `FindingsTab` matches `review.run_id` against it for `ReviewRunAccordion` → `VerdictBanner`. Need run data in another PR-detail component → take it from `prRuns`; don't call `usePrRuns` again. Evidence: `src/lib/format-cost.ts` (`formatUsd`), `src/app/repos/[repoId]/pulls/[number]/page.tsx` (`usePrRuns`), `FindingsTab.tsx` (`prRuns`).

## Tool & Library Notes
<!-- - **YYYY-MM-DD** — <dependency quirk, version gotcha, surprising default> → <how to handle it>. -->

## Recurring Errors & Fixes
<!-- - **YYYY-MM-DD** — <symptom> → cause: <cause> → fix: <fix>. Evidence: `path/file.ts` (`symbol`). -->

## Session Notes
<!-- ### YYYY-MM-DD, then one bullet per point the session accomplished or decided. -->

## Open Questions
<!-- - **YYYY-MM-DD** — <unresolved question> — <where to start investigating>. -->
