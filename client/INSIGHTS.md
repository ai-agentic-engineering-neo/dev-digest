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
- **2026-12-14** — Finding-severity display anywhere (counts, filters, popovers) → use `SEVERITIES` / `countBySeverity` / `sortBySeverity` from `@/lib/severity` (a `Record<Severity, …>` typed against the contract, so the UI-only `INFO` in `SEV` is excluded and a contract change breaks the build) and `FindingsSummary` from `@/components/findings-summary` (counts that open a findings popover on click). Take colors, icons and labels from `SEV` in `@devdigest/ui`. `Chip` can't color by severity (its active state is accent-blue), so the review-run pills are a local `SeverityFilter`. On PR detail, the Timeline gets each run's findings through `findingsByRun`, built in `FindingsTab` from the loaded reviews' `run_id`; it adds no extra request. Evidence: `src/lib/severity.ts` (`countBySeverity`), `src/components/findings-summary/FindingsSummary.tsx` (`FindingsSummary`), `FindingsTab.tsx` (`findingsByRun`), `FindingsPanel/_components/SeverityFilter/SeverityFilter.tsx` (`SeverityFilter`).
- **2026-12-14** — A popover or menu inside the PR list gets clipped, because the table wrapper has `overflow: hidden` → render it with `createPortal` to `document.body` at a `position: fixed` measured from the trigger (`calculatePopoverPosition`), and close it on scroll and resize. React events from a portal still bubble to its React parents, so call `stopPropagation` on the trigger and on the popover root; otherwise the `PRRow` click navigates to the PR. Evidence: `src/app/repos/[repoId]/pulls/styles.ts` (`tableCard`), `src/components/findings-summary/FindingsPopover.tsx` (`onClick`), `src/components/findings-summary/helpers.ts` (`calculatePopoverPosition`).
- **2026-12-20** — Supersedes the shared-code rule in the 2026-12-13 entry (its cost formatting part still holds): new client code goes by the `frontend-architecture` skill. Logic about the product goes in `src/domains/<domain>/` or `src/domains/shared/`, `src/lib/` is only for code with no product knowledge, and new folders get no `helpers.ts` or `styles.ts`. Files already in `src/lib/` (`format-cost.ts`, `severity.ts`, …) are still the right import until `docs/refactoring-backlog.md` moves them. Evidence: `.claude/skills/frontend-architecture/SKILL.md` ("Existing code").

## Tool & Library Notes
<!-- - **YYYY-MM-DD** — <dependency quirk, version gotcha, surprising default> → <how to handle it>. -->

## Recurring Errors & Fixes
<!-- - **YYYY-MM-DD** — <symptom> → cause: <cause> → fix: <fix>. Evidence: `path/file.ts` (`symbol`). -->
- **2026-12-14** — A test fails with next-intl "No intl context found" after calling `rerender(...)` → cause: `renderWithProviders` wraps the element itself instead of passing RTL's `wrapper` option, so `rerender` renders without `NextIntlClientProvider` → fix: render each state in its own test with `renderWithProviders`, or wrap the rerendered element in the providers yourself. Evidence: `src/test/render.tsx` (`renderWithProviders`), `SeverityFilter.test.tsx`.
- **2026-12-14** — The Next dev server shows "Module not found: Can't resolve './contracts/findings.js'" from `src/vendor/shared/index.ts`, while `pnpm typecheck` and `pnpm test` both pass → cause: a **runtime** import from `@devdigest/shared` (for example the zod enum `Severity`). The shared package uses `.js` ESM specifiers, which `tsc` and vitest resolve but Next's webpack doesn't → fix: import only types from `@devdigest/shared` in client code (`import type`), and restate any value you need locally behind a `Record<ContractType, …>` so it still tracks the contract. Typecheck and tests can't catch this, so open the page in the running app after adding an import. Evidence: `src/lib/severity.ts` (`RANK`), `src/vendor/shared/index.ts`.

## Session Notes
<!-- ### YYYY-MM-DD, then one bullet per point the session accomplished or decided. -->

## Open Questions
<!-- - **YYYY-MM-DD** — <unresolved question> — <where to start investigating>. -->
