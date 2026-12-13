# server/ — Engineering Insights

- Read before working in this module; entries are high-confidence guidance.
- Append-only via `.claude/skills/engineering-insights` — add entries at the end of the matching section; never edit or delete existing lines.

## What Works
<!-- - **YYYY-MM-DD** — <approach that proved itself> → <when to use it>. Evidence: `path/file.ts` (`symbol`). -->

## What Doesn't Work
<!-- - **YYYY-MM-DD** — <dead end or antipattern> → <what to do instead>. Evidence: `path/file.ts` (`symbol`). -->
- **2026-12-13** — Adding a per-run metric (cost, tokens…) by recomputing it server-side or calling the model again → `ReviewOutcome` from `reviewPullRequest` already carries `tokensIn`/`tokensOut`/`costUsd`; thread it through `completeAgentRun` + `trace.stats`. The cost source depends on the provider: OpenRouter uses its billed `usage.cost`, else the container-injected `PriceBook.estimate` (live prices); the OpenAI and Anthropic adapters call the static `estimateCost` table directly, so an unlisted model gives `costUsd: null` → add it to `adapters/llm/pricing.ts`. Evidence: `src/modules/reviews/run-executor.ts` (`costUsd`), `src/platform/container.ts` (`priceBook`), `src/adapters/llm/openai.ts` (`estimateCost`).

## Codebase Patterns
<!-- - **YYYY-MM-DD** — <convention or design decision not visible from one file>. Evidence: `path/file.ts` (`symbol`). -->
- **2026-12-13** — PR-list rollups in `GET /repos/:id/pulls` (SCORE, COST) use one `inArray(prId)` query ordered newest-first and keep the first row per key in JS. SCORE is grouped inline (`latestReviewByPr`); COST's grouping is a pure, unit-tested helper (`latestRoundCost` in `modules/pulls/status.ts`). Put a new rollup's logic in `status.ts`, keep unknown money `null` (UI shows "—", never 0), and test the SQL filter (e.g. `status = 'done'`) in an `.it.test.ts`, because the helper never sees unfiltered rows. Evidence: `src/modules/pulls/routes.ts` (`latestReviewByPr`, `doneRunsByPr`), `test/reviews.it.test.ts` ("PR-list cost counts only done runs").
- **2026-12-13** — Supersedes 2026-12-13 entry on PR-list rollups (file name only): `modules/pulls/status.ts` was renamed to `modules/pulls/helpers.ts` (it held status, severity and cost helpers, and `helpers.ts` is the module shape in `server/CLAUDE.md`); its unit test is `test/pulls-helpers.test.ts`. The COST helper is now `calculateLatestRoundCost` (renamed from `latestRoundCost`: exported functions start with a verb). Put a new rollup's logic in `pulls/helpers.ts`. Evidence: `src/modules/pulls/helpers.ts` (`calculateLatestRoundCost`).

## Tool & Library Notes
<!-- - **YYYY-MM-DD** — <dependency quirk, version gotcha, surprising default> → <how to handle it>. -->

## Recurring Errors & Fixes
<!-- - **YYYY-MM-DD** — <symptom> → cause: <cause> → fix: <fix>. Evidence: `path/file.ts` (`symbol`). -->

## Session Notes
<!-- ### YYYY-MM-DD, then one bullet per point the session accomplished or decided. -->

## Open Questions
<!-- - **YYYY-MM-DD** — <unresolved question> — <where to start investigating>. -->
