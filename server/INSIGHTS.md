# server — insights

Non-obvious lessons that the code and README don't tell you. Maintained by `/engineering-insights`
(`.claude/skills/engineering-insights/`); read it before working here.
**Append-only:** insert new lines directly under a section heading (newest first); never edit or
delete existing ones — correct with a new `Supersedes YYYY-MM-DD: …` line. Pruning is a manual monthly review.
Entry: `- YYYY-MM-DD — <what, concrete> — <path + symbol> — <what to do>`

## What Works

- 2026-11-20 — it-tests can hit `GET /repos/:id/pulls` with no GitHub mock (the sync error is swallowed and persisted PRs are served), and `MockLLMProvider` reports `costUsd: 0.001` per structured call — `test/reviews.it.test.ts` "run cost" — reuse `appWith()` + `setupRepoAndPr()` and insert edge-case `agentRuns` rows directly instead of driving failures through the LLM.

## What Doesn't Work

## Codebase Patterns

- 2026-11-21 — PR-list Findings column counts each agent's LATEST review (re-runs supersede), dismissed excluded; the score ring still uses the PR's single latest review — `modules/pulls/findings-summary.ts` `latestReviewPerAgent`/`summarizeFindings`, wired in `modules/pulls/routes.ts` — the per-run counters on the PR page deliberately count everything in that run (incl. dismissed); don't "align" the two.

- 2026-11-20 — Supersedes 2026-11-20 (run cost dropped): cost is now persisted — `agent_runs.cost_usd` (migration `0010`) is written only on done runs in `run-executor.ts` `runOneAgent`, mirrored in `trace.stats.cost_usd` and summed per PR in `modules/pulls/routes.ts` — keep NULL (unknown: failed/cancelled/pre-feature/unpriced model) distinct from 0; the UI renders NULL as "—".

- 2026-11-20 — Run cost is already computed end to end (`reviewPullRequest` → `ReviewOutcome.costUsd`; OpenRouter sends `usage: { include: true }` and uses the real `usage.cost`), but `run-executor.ts` drops it because migration `0009` removed `agent_runs.cost_usd` — re-add the column; don't build a new pricing path.

- 2026-11-20 — `PromptCache` in `platform/model-router.ts` defaults to `now = () => 0`, so entries never expire — pass a real clock if you ever wire it.

## Tool & Library Notes

- 2026-11-25 — installed dependency-cruiser is 17.4.3 but the online docs describe v18: `--baseline` / `--baseline-mode` don't exist here (use `npx depcruise-baseline src` + `--ignore-known`), and pnpm resolves packages to `node_modules/.pnpm/<pkg>@<ver>/node_modules/<pkg>/` — `.claude/skills/onion-architecture/assets/dependency-cruiser.cjs` — match `node_modules/<pkg>/` in rule paths and check `npx depcruise --help` before copying flags from the docs.

- 2026-11-20 — Drizzle `sum(col)` is typed and returned as `string | null` even for `double precision` (pg numeric aggregate) — `modules/pulls/routes.ts` list cost — convert with `Number()` after the null check, or the JSON ships `"0.001"`.

## Recurring Errors & Fixes

- 2026-11-30 — A running `pnpm dev` (tsx watch) picks up a new Drizzle column before the DB has it, so existing routes start returning 500 (`GET /agents` after adding `agent_skills.enabled`) while it-tests stay green, because testcontainers migrates fresh — `src/db/schema/*.ts` — after `pnpm db:generate`, run `pnpm db:migrate` against the dev DB too.

- 2026-11-21 — `pnpm typecheck` only covers `src/**` (`tsconfig.json` `include`), so a test insert missing a NOT NULL column (e.g. `t.reviews` without `workspaceId`) type-checks and fails only at runtime with Postgres 23502 — `test/*.it.test.ts` — when inserting rows directly in it-tests, copy every `.notNull()` column without a default from `src/db/schema/*.ts`.

## Session Notes

## Open Questions
