# server — INSIGHTS

Append-only log of non-obvious things learned. Read before working, write only what is new.
Entry: `YYYY-MM-DD — claim — why / what to do (`path` · `symbol`)`. No line numbers.

## What Works
<!-- Approaches that succeeded after alternatives were weighed or tried. -->

## What Doesn't Work
<!-- Dead ends and antipatterns, with the reason. Most valuable section. -->

- 2026-11-19 — `server/docker-compose.yml` publishes 5432 on all interfaces, root one is 127.0.0.1 only — prefer root.

## Codebase Patterns
<!-- Conventions and architecture decisions not obvious from a single file. -->

- 2026-11-19 — `src/vendor/shared` differs from `client/src/vendor/shared` (adapters, eval-ci, knowledge, productionize, trace) — diff both before changing a contract.
- 2026-11-19 — `platform/{grounding,prompt,structured}.ts` are re-export shims over reviewer-core — change logic in reviewer-core.
- 2026-11-19 — Schema contains every milestone's tables; empty tables are not dead code.

- 2026-11-19 — `GET /repos/:id/pulls` now returns `findings: PrFindingPreview[]` (open findings of the newest review per agent; rationale cut to 240 chars) — `PrMeta` is edited identically in `server/` and `client/src/vendor/shared/contracts/platform.ts` (also noted in client/INSIGHTS.md) (`modules/pulls/findings.ts` · `aggregatePrFindings`).

- 2026-11-23 — Skill link == enabled: `agent_skills` has only `order`, no per-agent flag; a skill reaches the prompt only if linked AND `skills.enabled` (global) — `run-executor.ts` filters, so unchecking in the agent tab = unlink (`modules/reviews/helpers.ts` · `formatSkillBlocks`).
- 2026-11-23 — Drizzle `text(..., {enum})` columns are TS-only: adding a value (e.g. `skills.source` `imported_file`) needs no migration but the schema file must be edited too, or `SkillSource` stops typechecking against the DB (`db/schema/skills.ts`).

- 2026-11-23 — `INJECTION_GUARD` is only appended by `assemblePrompt`; a standalone `completeStructured` call (conventions extractor) must append it itself and wrap file text with `wrapUntrusted` — it is now exported from reviewer-core and the `platform/prompt.ts` shim (`modules/conventions/helpers.ts` · `buildExtractionMessages`).
- 2026-11-23 — `conventions` has only a boolean `accepted` (no status/createdAt): reject = DELETE the row, and re-scan replaces only `accepted=false` rows, skipping new rules equal to an accepted one — no migration needed (`modules/conventions/repository.ts` · `replacePending`).
- 2026-11-23 — Skill restore is append-only: `POST /skills/:id/versions/:version/restore` re-saves the old body through `repo.update`, so restoring v1 on v3 creates v4, and restoring the body that is already current is a no-op (no bump) (`modules/skills/service.ts` · `restoreVersion`).
- 2026-11-30 — `buildApp` reaps every `running` run on boot, so a test that needs an in-flight `agent_runs` row must insert it after building the app (`app.ts` · `reapStaleRuns`).
- 2026-11-30 — `checks.sh` `boundaries` fails on old violations once a file is edited (fat `pulls/routes.ts`, old repository type imports) — put new routes in a separate plugin, as `modules/pulls/lookup-routes.ts` does (`.claude/scripts/depcruise-boundaries.cjs`).
- 2026-11-30 — Running a disabled agent by id is a 409 `agent_disabled` for every client, so the web `RunReviewDropdown` lists only enabled agents — check UI callers before adding a run rule (`modules/reviews/service.ts` · `resolveTargets`).
- 2026-11-30 — `repoIntel.getBlastRadius` answers a `partial` index with `degraded: false`, and its ripgrep fallback always says `no_data` — read `getIndexState` too when an incomplete index must be shown (`modules/blast/helpers.ts` · `degradedReason`).
- 2026-11-30 — Blast limits differ from their names: `MAX_CALLERS_PER_SYMBOL` slices ALL callers to 20 on the persistent path, the fallback is uncapped, and `BFS_DEPTH` is not applied (direct callers only) (`modules/repo-intel/service.ts` · `tryPersistentBlast`).
- 2026-11-30 — Index status `full` does not mean current: check `lastIndexedSha` from `GET /repos/:id/index-state` and resync before judging a blast map (`modules/repo-intel`).
- 2026-12-03 — `POST /repos/:id/refresh` does NOT advance the clone's working tree; only `POST /repos/:id/resync` (`RepoIntelService.resyncRepo` → `git.sync`) does, and it also runs an incremental reindex — anything that must read fresh files from the clone calls resync (`modules/repo-intel/routes.ts`).
- 2026-12-03 — `PromptLog` previews accept only trusted labels (`system_prompt|skill|system_template`), so spec/document text never goes into them; project-context logs carry paths and counts only (`modules/reviews/prompt-log.ts`, `modules/context-docs/service.ts` · `resolveForRun`).
- 2026-12-04 — `PromptLogContext.feature` is a closed union (`review|intent|conventions|onboarding`), so the PR brief logs under `'intent'` — add `'brief'` to the union in `platform/prompt-log.ts` and switch `modules/brief/service.ts` · `logPrompt` when that file may be edited.
- 2026-12-09 — Eval prompts copy the product-review wording on purpose so `modules/eval` never imports `modules/reviews`: when the review task line or skill-block format changes, update the eval copies too, or eval runs stop measuring the real prompt (`modules/eval/helpers.ts` · `evalTaskLine`, `formatFrozenSkills`).
- 2026-12-09 — The review task line's guard "Never withhold or downgrade a security or correctness finding" overrides the agent's system prompt: in the sensitivity test, a style-only Security Reviewer prompt still reported 5 of 6 security cases as CRITICAL (recall 0.83, not near 0). A broken agent prompt therefore lowers security eval metrics much less than you would expect (`modules/eval/helpers.ts` · `evalTaskLine`).
- 2026-12-09 — `checks.sh` `contracts-sync` compares changed hunks, so editing a line that already differed between the two `vendor/shared` copies (the `eval-ci.ts` import line) fails even when both edits are correct — the eval-pipeline run accepted this as old drift; aligning the line needs the old drift fixed first (`.claude/scripts/checks.sh`).
- 2026-12-09 — Skill-link changes (`setSkills`) do not bump `agents.version` or write `agent_versions`, so a version snapshot's `skills` can lag the live links — matters for any future full-config restore; the prompt-only promote leaves links untouched (`modules/agents/repository.ts` · `setSkills`, `updateSystemPromptIfVersion`).
- 2026-12-09 — The `agents` table has no `updatedAt` column, so `getById` rows carry no such key and `toMatchObject({...agent, updatedAt: expect.anything()})` fails (`test/agents-versions.it.test.ts`).
- 2026-12-10 — Skill eval runs live in `eval_runs` with `agent_id` NULL (`owner_kind='skill'`, host in `host_agent_id` + `snapshot->'host'`); agent views stay clean only because they `innerJoin(agents, eval_runs.agent_id)` — NEVER turn those into left joins (`modules/eval/repository.ts`).
- 2026-12-14 — `MockGitHubClient.findOpenPr`/`openPullRequest` are keyed by repo + head branch (they used to be global, so one test's PR leaked into every other); an `.it` test that installs several agents must use one repo per agent, because a second agent in the same repo is a 409 `repo_has_other_agent` (`adapters/mocks.ts`, `test/ci-export.it.test.ts`).
- 2026-12-14 — `RunBus.complete()` deletes the cancel flag, and `ReviewService.cancelRun` calls `cancel` then `complete`, so a running agent never sees `isCancelled`; the executor checks `isCancelled || isComplete`, and `completeAgentRun` only updates `queued|running` rows so a late `done` cannot overwrite `cancelled` (`platform/sse.ts`, `modules/reviews/run-executor.ts`, `repository/run.repo.ts`).
- 2026-12-14 — `ReviewRunResponse.multi_agent_run_id` is required (null for legacy `agentId`/`all` requests); any server code or test fixture that builds the response must set it or typecheck breaks (`vendor/shared/contracts/review-api.ts`).

## Tool & Library Notes
<!-- Dependency / CLI quirks, versions. -->

- 2026-11-23 — fflate `unzipSync` `filter` sees `originalSize` before decompressing: use a list pass (filter returns false for all) to pick the one SKILL.md and check its size, then a second pass that decompresses only that entry — keeps scripts in the archive undecompressed (`modules/skills/import.ts`).
- 2026-11-23 — A per-route `bodyLimit` larger than Fastify's global 1MB works (skills import preview uses 2MB) (`modules/skills/routes.ts`).
- 2026-11-26 — `OpenRouterProvider.completeStructured` ignores `req.timeoutMs` — wrap the call in `withTimeout` (`reviewer-core/src/llm/openrouter.ts`, `modules/intent/service.ts` · `askModel`).
- 2026-11-30 — A rate-limit 429 comes back with error code `internal_error`; API clients must key on the HTTP status (`app.ts`).
- 2026-12-03 — `@fastify/rate-limit` is not registered when `NODE_ENV=test`, so a 429 route test must build the app with `NODE_ENV=development` (an `.it` test, as `onboarding-routes.it.test.ts` does) (`app.ts`).
- 2026-12-03 — Drizzle conditional upsert `onConflictDoUpdate({ target, set, setWhere }).returning()` returns `[]` when `setWhere` blocks the update — a cheap "not replaced" signal; this is how a `skeleton` tour never overwrites a stored `full` one (`modules/onboarding/repository.ts` · `saveRespectingFull`).
- 2026-12-03 — `PromptSectionName`/`PromptSectionSource` in reviewer-core are closed unions, so a new standalone LLM feature has no own source label: onboarding logs under the `conventions` source until reviewer-core adds one (`reviewer-core/src/prompt-sections.ts`, `modules/onboarding/helpers.ts` · `describeTourSections`).
- 2026-12-03 — `Provider` in `vendor/shared/contracts/knowledge.ts` is declared in the Agents section near the end; a schema that uses it must sit after it, or the zod object throws a TDZ ReferenceError at module load (`OnboardingModelRef`).
- 2026-12-09 — `drizzle-kit generate` stops at an interactive create-or-rename prompt when tables or columns are both dropped and added, and the agent shell has no TTY — generate in two stages: remove the tables from the schema and generate, then restore them and generate again (two plain generated migrations, nothing hand-edited) (`db/migrations` 0013/0014).
- 2026-12-09 — Inside a transaction, use `.onConflictDoNothing().returning()` and look up the existing row on `[]` instead of catching `23505`: a caught unique violation still aborts the Postgres transaction (`modules/eval/repository.ts`).
- 2026-12-09 — A raw `sql\`col->'key'\`` select on a jsonb column comes back as a string from postgres-js — add `.mapWith(JSON.parse)` (`modules/eval/repository.ts` · frozen `skills`).
- 2026-12-10 — `drizzle-kit generate` cannot change an existing table's primary key: it comments out `DROP CONSTRAINT` and the migration then fails with `column "agent_id" is in a primary key` — give the new owner its own table instead (`eval_skill_datasets`); always read generated SQL for `--` lines before `db:migrate`.
- 2026-12-10 — `implementer-guard` blocks agents from deleting/reverting generated migrations and from Bash text containing history-changing git commands (even inside heredocs) — the orchestrator removes an untracked bad migration and `git checkout`s `_journal.json`; write docs mentioning git commands with the Write tool.

## Recurring Errors & Fixes
<!-- `exact error text` — cause — fix. -->

- 2026-11-19 — Migrations don't run on boot — `pnpm db:migrate` (dev.sh does it).
- 2026-11-19 — `Could not find a working container runtime strategy` — cause: Docker is Rancher Desktop (socket `~/.rd/docker.sock`), yet `dockerAvailable()` still returns true so `*.it.test.ts` fail instead of skipping — fix: run with `DOCKER_HOST=unix://$HOME/.rd/docker.sock TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE=/var/run/docker.sock` (`test/helpers/pg.ts`).
- 2026-11-19 — `pnpm db:generate` fails with `drizzle-kit: exec: node: not found` plus a pnpm "lockfile entries failed verification (minimumReleaseAge)" install error — cause: pnpm's pre-run install check, and nvm's node is not on the agent shell PATH — fix: prepend the nvm node `bin` to PATH and run `./node_modules/.bin/drizzle-kit generate` directly (bypasses the install check).
- 2026-11-26 — `TypeError: Cannot read properties of undefined (reading 'skills')` in `test/skills.it.test.ts` (flaky, ~1 in 10 full `.it` runs, also on untouched code) — cause (from reading, not proven): `completeAgentRun` runs before `saveRunTrace`, so a test that waits for run status can read the trace too early (`modules/reviews/run-executor.ts` · `runOneAgent`). 2026-12-04: it failed 2 of 3 full `checks.sh --changed` runs on a branch that did not touch reviews/skills, yet passed 4/4 alone and in the third full run — rerun before suspecting your change.
- 2026-11-26 — Review integration tests use real secrets: since the intent step, `reviews.it`/`skills.it` would call GitHub and OpenRouter with local keys — run them with `HOME=<empty dir>` and empty `*_API_KEY`/`GITHUB_TOKEN`, keeping `DOCKER_HOST` built from the real HOME (`adapters/secrets/local.ts`); 2026-12-09: eval run-all also reaches providers through dev keys, so eval `.it` tests build the app with `secrets: { get: async () => undefined }` (`test/eval.it.test.ts`).
- 2026-11-30 — `Diff ready — 0 changed file(s)` followed by verdict `approve`, score 100 — cause: for a merged PR `git diff main...head` is empty, and the `pr_files` fallback is filled only by opening the PR (`GET /pulls/:id`), which MCP never does — fix: not fixed yet; open the PR in the web UI before running (`modules/reviews/diff-loader.ts` · `loadDiff`).

- 2026-12-14 — `server-typecheck` FAIL with `Cannot find module 'openai'`/`'zod'` in `reviewer-core/src/llm/*` plus TS2322 in `adapters/llm/{anthropic,openai}.ts` — cause: a fresh worktree has no `reviewer-core/node_modules` (only `dev.sh` installs it) — fix: `cd reviewer-core && npm ci`, then rerun `checks.sh`; the failure is not caused by your change.

## Session Notes
<!-- ### YYYY-MM-DD — task, then 1–3 bullets of what was added. -->

### 2026-11-19 — Run Cost Badge (persist `agent_runs.cost_usd`)
- Added two Recurring Errors: Testcontainers under Rancher Desktop, and `db:generate` failing in the agent shell. Spec: `specs/01-run-cost-badge.md`.

### 2026-11-23 — Skills (M2)
- Added skill-link semantics, Drizzle text-enum note, fflate two-pass unzip and per-route bodyLimit. Spec: `specs/02-skills.md`.

### 2026-11-23 — Conventions Extractor + API Contract Reviewer
- Added INJECTION_GUARD reuse rule and conventions reject/re-scan semantics. Spec: `specs/03-conventions.md`.

### 2026-11-23 — Skill versioning page
- Added the append-only restore semantics. Spec: `specs/02-skills.md`.

### 2026-11-26 — Intent Layer. Spec: `specs/04-intent-layer.md`
- Added the OpenRouter timeout gap, the flaky skills trace test and the real-keys hazard in integration tests.

### 2026-11-30 — MCP support
- Added boot reaping, boundaries, disabled-agent and 429 notes. Spec: `specs/06-mcp-support.md`.
### 2026-12-03 — Project Context (plan `specs/2026-12-03-project-context.plan.md`)
- Added the refresh-vs-resync clone semantics and the PromptLog trusted-labels rule.

### 2026-12-04 — PR Brief (plan `specs/2026-12-04-pr-brief.plan.md`)
- Added the closed `PromptLogContext.feature` union and the `skills.it` flake frequency under full `checks.sh` runs.

### 2026-11-30 — Blast radius
- Added partial-index reporting, the real blast limits and the stale-`full`-index trap. Spec: `specs/07-blast-radius.md`.

### 2026-12-09 — Eval pipeline (plan `specs/2026-12-09-eval-pipeline.plan.md`)
- Added eval prompt-copy drift, contracts-sync on drifted lines, two-stage drizzle generate without TTY, onConflictDoNothing in transactions, jsonb mapWith; extended the real-keys entry.

### 2026-12-09 — Eval promote run (plan `specs/2026-12-09-eval-promote-run.plan.md`)
- Added the setSkills/version gap and the agents-no-updatedAt test trap. `.it` tests ran fine from the main shell even though the subagent sandbox could not reach Docker.

### 2026-12-10 — sdd-run skill-evals
- Skill evals run: owner model of eval tables, drizzle PK-change dead end, implementer-guard behaviour.

### 2026-12-14 — sdd-run agent CI export (plan `specs/2026-12-14-agent-ci-export.plan.md`)
- Added the per-repo MockGitHubClient PR keying, the missing `reviewer-core/node_modules` typecheck failure, and two deferred security items as open questions.

## Open Questions
<!-- - [ ] YYYY-MM-DD — question — look at: … -->

- [ ] 2026-12-14 — `CiResultArtifact` ints (`findings_count`, `critical`, `duration_ms`, …) have no `.max()` but the `ci_runs` columns are Postgres `integer`: an artifact with `1e12` makes `recordCompletedRun` throw, so that repo's refresh fails on every call (security review, MEDIUM, deferred) — look at: `vendor/shared/contracts/eval-ci.ts` (both copies), `modules/ci/service.ts` · `refresh`.
- [ ] 2026-12-14 — `extractSingleFile` trusts the zip header's `originalSize`; a falsified header could inflate far past 64 KB before the post-inflate length check (security review, MEDIUM, deferred) — look at: whether fflate `unzipSync` enforces the declared size, `adapters/github/artifact-zip.ts`.
