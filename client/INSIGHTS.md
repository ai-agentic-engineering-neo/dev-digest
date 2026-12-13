# client/ — Engineering Insights

- Read before working in this module; entries are high-confidence guidance.
- Append-only via `.claude/skills/engineering-insights` — add entries at the end of the matching section; never edit or delete existing lines.

## What Works
<!-- - **YYYY-MM-DD** — <approach that proved itself> → <when to use it>. Evidence: `path/file.ts` (`symbol`). -->

## What Doesn't Work
<!-- - **YYYY-MM-DD** — <dead end or antipattern> → <what to do instead>. Evidence: `path/file.ts` (`symbol`). -->
- **2026-12-13** — Choosing decimals or units from the raw value before `toFixed` rounds → gives fake zeros and the wrong precision at boundaries ($0.00004 → "$0.0000", $0.9999 → "$1.000", 999,950 tokens → "1000.0K"). Round first, then choose decimals or unit from the rounded value, and give non-zero values below the smallest step a floor like "<$0.0001". Test the boundary values. Evidence: `src/components/run-cost-badge/helpers.ts` (`formatUsd`, `formatTokenCount`).

## Codebase Patterns
<!-- - **YYYY-MM-DD** — <convention or design decision not visible from one file>. Evidence: `path/file.ts` (`symbol`). -->
- **2026-12-13** — Cost/token display anywhere in the UI → reuse `RunCostBadge`, `formatUsd`, `formatTokenCount` from `@/components/run-cost-badge` (missing → "—" via `NO_VALUE`, genuine 0 → "$0.00"); don't add per-screen formatters. On PR detail, `usePrRuns` is called once in `page.tsx` and passed down as the `prRuns` prop; `FindingsTab` matches `review.run_id` against it for `ReviewRunAccordion` → `VerdictBanner`. Need run data in another PR-detail component → take it from `prRuns`; don't call `usePrRuns` again. Evidence: `src/components/run-cost-badge/helpers.ts` (`formatUsd`), `src/app/repos/[repoId]/pulls/[number]/page.tsx` (`usePrRuns`), `FindingsTab.tsx` (`prRuns`).
- **2026-12-13** — Supersedes 2026-12-13 entries citing `src/components/run-cost-badge/helpers.ts`: the cost/token formatters (`formatUsd`, `formatTokenCount`, `formatTokenFlow`, `NO_VALUE`) moved to `src/lib/format-cost.ts` because the trace drawer uses them without the badge; import them from `@/lib/format-cost`. `@/components/run-cost-badge` now exports only `RunCostBadge`. Shared, non-component code goes in `src/lib/` as a topic-named file; `helpers.ts` is for functions used by one component or feature folder only. Evidence: `src/lib/format-cost.ts` (`formatUsd`), `src/components/run-cost-badge/index.ts`.

## Tool & Library Notes
<!-- - **YYYY-MM-DD** — <dependency quirk, version gotcha, surprising default> → <how to handle it>. -->

## Recurring Errors & Fixes
<!-- - **YYYY-MM-DD** — <symptom> → cause: <cause> → fix: <fix>. Evidence: `path/file.ts` (`symbol`). -->

## Session Notes
<!-- ### YYYY-MM-DD, then one bullet per point the session accomplished or decided. -->

## Open Questions
<!-- - **YYYY-MM-DD** — <unresolved question> — <where to start investigating>. -->
