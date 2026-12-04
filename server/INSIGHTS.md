# INSIGHTS — server

Non-obvious learnings for this module, maintained by the `engineering-insights` skill.
Read before non-trivial changes. **Append-only**: correct an entry with a dated
`CORRECTION:` bullet below it; don't edit or delete. Promote an entry to `AGENTS.md`
only if an agent is likely to hit it on most tasks. Prune in a periodic human review
when the file passes ~200 entries.

<!-- Entry: - YYYY-MM-DD · <ALWAYS/NEVER/do X> because <why> — evidence: path/to/file.ts (symbol) -->

## What Works

## What Doesn't Work
- 2026-12-04 · NEVER rely on `overrides.llm`/`git` alone in a `*.it.test.ts` that triggers a review run because `Container` falls back to the developer's real `~/.devdigest/secrets.json` (`LocalSecretsProvider`) for any un-mocked provider or `container.github()`. Since M3, every review derives intent via `review_intent` (anthropic) and `getIssue`, so such tests silently call real Anthropic/GitHub with the local key (reviews.it went 2.7 s → 12.9 s). Add `secrets: new MockSecretsProvider()` + `github: new MockGitHubClient()`, or run with `HOME=<empty dir>` — evidence: server/test/reviews.it.test.ts (appWith), server/src/platform/container.ts (buildLlm)

## Codebase Patterns
- 2026-11-27 · PR-list `cost_usd` is the TOTAL of every agent_run on the PR, not the latest round. The user corrected this: they want cumulative spend, and every re-run adds to it. Deleting a run from the timeline removes it from the total. Findings in the list still use the latest round (newest review per agent) — evidence: server/src/modules/pulls/cost.ts (totalRunCost), server/src/modules/pulls/findings-summary.ts
- 2026-11-26 · Grounding/prompt code lives in reviewer-core: `src/platform/grounding.ts` / `prompt.ts` / `structured.ts` are re-export shims of `@devdigest/reviewer-core`, so edits there have no effect or get lost — edit `reviewer-core/src/` instead.
  - CORRECTION 2026-11-27: the `src/platform/{grounding,prompt,structured}.ts` shims were deleted — import from `@devdigest/reviewer-core` directly; the rest of this entry (edit `reviewer-core/src/`) still holds.
- 2026-11-26 · `@devdigest/shared` is vendored twice (`server/src/vendor/shared` and `client/src/vendor/shared`) and the copies already differ (adapters, trace, knowledge, eval-ci, productionize) — a contract change that works in the API leaves client types disagreeing unless you update both copies and diff them.
- 2026-11-26 · Run cost (M1): reviewer-core always computed `ReviewOutcome.costUsd`, but run-executor dropped it and migration 0009 had dropped `agent_runs.cost_usd`; 0010 re-adds it. `RunStats.cost_usd` must stay `nullish` (not `nullable`): `run_traces` jsonb docs written before M1 lack the key and are parsed with the current contract.
- 2026-11-27 · NEVER copy the `constructor(private container: Container)` service shape from `repos`/`agents`/`reviews`/`repo-intel` into new code, because it is a service locator that hides the real dependencies and makes service tests build the whole container. Use `modules/pulls/` as the template instead: ports and `XxxServiceDeps` in `types.ts`, with the service composed in `routes.ts`. Rules are in `.claude/skills/onion-architecture/` — evidence: server/src/modules/pulls/types.ts (PullsServiceDeps)
- 2026-11-27 · ALWAYS persist the run trace (and `agent_run_skills`) BEFORE `completeAgentRun(status:'done')` because `waitForPrRuns` and the UI poll status, then read the trace — the old order let them read a pre-final trace — evidence: server/src/modules/reviews/run-executor.ts (runOneAgent)
- 2026-11-27 · Skills (M2) go in the SYSTEM message before the injection guard and are NOT `<untrusted>`-wrapped (the guard would tell the model to ignore them); trust for third-party skills is the importing human's explicit confirmation — evidence: reviewer-core/src/prompt.ts (assemblePrompt, renderSkillBlock)

## Tool & Library Notes
- 2026-11-26 · do NOT read the `{ severity: 'NOTICE', routine: 'transformCreateStmt' … }` objects printed by `pnpm db:migrate` as a failure because they are Postgres "already exists, skipping" notices (vector extension, `drizzle` schema, `__drizzle_migrations`) emitted on every run; success is the final `✓ migrations applied` — confirm a new column via `information_schema.columns` if in doubt — evidence: server/src/db/migrate.ts (runMigrations)
- 2026-11-26 · pnpm 11+ fails the install with `ERR_PNPM_IGNORED_BUILDS` (esbuild, ssh2, cpu-features, protobufjs) because it blocks dependency build scripts and the project has no approval config — use pnpm 10 (`npm i -g pnpm@10`), then delete the half-installed `node_modules`, since `scripts/dev.sh` skips the install whenever that folder exists.

## Recurring Errors & Fixes
- 2026-11-28 · `pnpm db:generate` aborts with "Interactive prompts require a TTY" when ONE schema change both adds and drops a column on a table (drizzle-kit asks whether it's a rename). In a non-interactive shell, split the change: add the new column → generate, then remove the old one → generate (conventions: 0013 add `status`, 0014 drop `accepted`) — evidence: server/src/db/migrations/0013_mixed_king_cobra.sql, 0014_odd_maelstrom.sql
- 2026-11-28 · `repoIntel.getConventionSamples()` filters out every path containing `eslint`, `prettier` or `.config.` (JUNK_PATH_PATTERNS) and returns [] for a repo that isn't indexed (the seeded acme/payments-api has no file_rank rows) → collect config files by explicit path, and expect extraction to 422 on the seeded repo — evidence: server/src/modules/conventions/constants.ts (CONFIG_FILES)
- 2026-11-28 · After merging main into a branch that refactored a route into routes → service → repository, check that main's new logic was PORTED into the service, not left behind: the GitHub conflict editor kept main's inline handler as dead code after `return service.listForRepo(...)`, so M1 findings + total cost silently vanished from the PR list. The client copy of prReview.json also lost main's `findingsPreview` block (only vitest caught it) — evidence: server/src/modules/pulls/service.ts (listForRepo), server/test/pulls-service.test.ts
- 2026-11-27 · A test run whose trace lacks expected prompt fields is usually a FAILED run: when a `MockLLMProvider` fixture fails the Review schema (e.g. `category: 'tests'` instead of `'test'`), the LLM call is recorded but the run fails and the trace is rebuilt from the log buffer. Assert `agent_runs.error` is null first — evidence: server/test/skills.it.test.ts
- 2026-11-28 · Claude Opus 5.5 / Sonnet 5.5 / Fable 5.1+ return 400 `tool_choice: type "tool" and "any" are not supported` on a FORCED tool_choice, and newer Claude models 400 on a custom `temperature`. The run fails in <1 s with `tokens_in = 0`, before any skill is used, so it looks like "skills don't run". The Anthropic adapter now picks params per model (`rejectsForcedToolChoice` / `rejectsSampling` → `auto` + a system instruction, no temperature, 16k tokens / 300 s for always-thinking models). `strict: true` is deliberately OFF: our JSON schema is OpenAI-flavoured (`zodResponseFormat`) and may trip Anthropic's strict subset; Zod `parseWithRepair` + reprompt validates instead. A reprompt after a `tool_use` must be a `tool_result` (is_error) or the API 400s. `@anthropic-ai/sdk` is still 0.33 (no `output_config.format`); upgrading it is the proper follow-up — evidence: server/test/anthropic-adapter.test.ts

## Session Notes

## Open Questions
