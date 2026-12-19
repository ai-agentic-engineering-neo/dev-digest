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
- **2026-12-13** — PR-list rollups in `GET /repos/:id/pulls` (SCORE, COST) use one `inArray(prId)` query ordered newest-first and keep the first row per key in JS. SCORE is grouped inline (`latestReviewByPr`); COST's grouping is a pure, unit-tested helper (`calculateLatestRoundCost` in `modules/pulls/helpers.ts`, tested in `test/pulls-helpers.test.ts`). Put a new rollup's logic in `pulls/helpers.ts`, keep unknown money `null` (UI shows "—", never 0), and test the SQL filter (e.g. `status = 'done'`) in an `.it.test.ts`, because the helper never sees unfiltered rows. Evidence: `src/modules/pulls/routes.ts` (`latestReviewByPr`, `doneRunsByPr`), `src/modules/pulls/helpers.ts` (`calculateLatestRoundCost`), `test/reviews.it.test.ts` ("PR-list cost counts only done runs").
- **2026-12-14** — The PR-list FINDINGS column is the latest review round, meaning the newest `kind='review'` review per (PR, agent). COST covers different runs: it totals every completed run. FINDINGS reuses the SCORE reviews query (plus `id`, `agentId`), picks round ids with `pickLatestRoundReviewIds`, then runs one `inArray(findings.reviewId)` query. A never-reviewed PR gets `findings: null` and a reviewed PR with no findings gets `[]`, so the UI can tell them apart. `PrMeta.findings` carries only the fields the popover needs (`PrFindingSummary`). Extend that schema rather than send full `FindingRecord`s on the list. `rollupSeverities` in the same file is an unused scaffold; the client counts from the list. Evidence: `src/modules/pulls/routes.ts` (`findingsByPr`), `src/modules/pulls/helpers.ts` (`pickLatestRoundReviewIds`, `mapFindingToSummary`), `test/reviews.it.test.ts` ("PR-list findings: latest review round only").
- **2026-12-19** — Supersedes 2026-12-13 entry (COST part only): PR-list COST is now the total of every `done` run on the PR, re-runs included, and `calculateLatestRoundCost` is gone. A plain total → sum it in SQL with `groupBy(prId)`, because `SUM` already skips null costs and returns null when all are unknown; typed as ``sql<number | null>`sum(...)` `` because Drizzle's `sum()` helper returns a string. "Newest per agent" logic still belongs in a unit-tested helper (`pickLatestRoundReviewIds`). Rules that live in SQL → test them in an `.it.test.ts`. Evidence: `src/modules/pulls/routes.ts` (`totalCostByPr`), `test/reviews.it.test.ts` ("PR-list cost totals every done run").

## Tool & Library Notes
<!-- - **YYYY-MM-DD** — <dependency quirk, version gotcha, surprising default> → <how to handle it>. -->

## Recurring Errors & Fixes
<!-- - **YYYY-MM-DD** — <symptom> → cause: <cause> → fix: <fix>. Evidence: `path/file.ts` (`symbol`). -->
- **2026-12-19** — A cancelled run keeps calling the model and later flips back to `done` → cause: `cancelRun` calls `runBus.cancel()` and then `runBus.complete()`, which deletes the cancel flag, so the engine's next `checkCancelled` sees nothing. `completeAgentRun` then overwrites the row without checking its status. Agents still queued in the same "run all" also start → fix: keep the flag until the executor has seen it, and skip rows that are already `cancelled`. Until that's fixed, only restarting the API stops a run. Evidence: `src/modules/reviews/service.ts` (`cancelRun`), `src/platform/sse.ts` (`complete`), `src/modules/reviews/repository/run.repo.ts` (`completeAgentRun`).

## Session Notes
<!-- ### YYYY-MM-DD, then one bullet per point the session accomplished or decided. -->

## Open Questions
<!-- - **YYYY-MM-DD** — <unresolved question> — <where to start investigating>. -->
