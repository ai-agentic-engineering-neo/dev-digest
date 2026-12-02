# server — insights

Lessons for anyone working in `server/` (except `src/modules/repo-intel/`, which has its own file).
Written through the `engineering-insights` skill (`.claude/skills/engineering-insights/SKILL.md`).

- **Append-only:** add a new entry at the end of the right section. Never rewrite or delete existing entries.
- **No duplicates:** grep every `insights.md` and `CLAUDE.md` first. A pitfall that bites twice becomes one line under **Gotchas** in `CLAUDE.md`.
- **Entry:** `### YYYY-MM-DD — title`, then **Where:** (`path:LINE` (`symbol`), or `n/a — <reason>`), **Symptom**, **Cause**, **Do instead**. Older entries use **Fix / status**.
- **Trust:** entries are hints, partly written by an LLM. Verify against the code before relying on one.

## What Works
<!-- Approaches and solutions that proved effective here. -->

### 2026-11-29 — test a lock race deterministically by queueing both requests behind the lock
**Where:** `server/test/conventions.it.test.ts:236` (`waitForLockQueue`)
**Symptom:** firing PATCH and re-scan with `Promise.all` against real Postgres may not overlap, and one valid order answers `convention_not_found`.
**Cause:** the order of two independent requests is not controlled.
**Do instead:** hold the advisory lock in a test transaction, start request A, wait until `pg_locks` shows one ungranted `advisory` lock, start B, wait for two, then commit. `startPg` has a pool of 5 connections.

## What Doesn't Work
<!-- Dead ends, rejected approaches, antipatterns: what was tried, why it failed, what to do instead. Most valuable section. -->

### 2026-12-01 — delete + insert in one transaction still duplicates rows when two requests overlap
**Where:** `server/src/modules/pulls/infrastructure/drizzle-pull-detail.repository.ts:18` (`replaceDetail`), `server/test/pulls-detail-refresh.it.test.ts:171` (overlap test)
**Symptom:** two parallel `GET /pulls/:id` left every `pr_files` row twice; `pr_files` and `pr_commits` have no unique constraint.
**Cause:** under READ COMMITTED the second `DELETE` does not see the rows the first transaction inserted.
**Do instead:** make the first statement of the transaction lock the parent row (here the `pull_requests` update). To test it, hold the row `FOR UPDATE` in a test transaction, start both requests, wait for two `wait_event_type = 'Lock'` rows in `pg_stat_activity`, then commit.

## Codebase Patterns
<!-- Conventions and architecture decisions that are not obvious from the code. -->

### 2026-11-21 — reviews bypass JobRunner; single-instance assumption
**Where:** `server/src/modules/reviews/service.ts:133` (`ReviewService.runReview → executeRuns`), `server/src/modules/reviews/service.ts:93` (`ReviewService.reapStaleRuns`), `server/src/platform/sse.ts:103` (`runBus`)
**Symptom:** clone/index jobs live in the `jobs` table, review runs do not.
**Cause:** `ReviewService.runReview` fires `executeRuns` without awaiting (fire-and-forget); progress goes over `runBus` (in memory).
**Fix / status:** by design for the starter. A restart loses in-flight runs; `reapStaleRuns` marks them failed on boot. Multiple API replicas are not supported.

### 2026-11-21 — job handlers are registered as a side effect of route registration
**Where:** `server/src/modules/repos/routes.ts:24` (`registerCloneJobHandler`), `server/src/modules/repo-intel/routes.ts:30` (`registerIndexJobHandlers`), `server/src/modules/repos/service.ts:69` (`RepoService.registerCloneJobHandler → jobs.enqueue`), `server/src/platform/jobs.ts:49` (`JobRunner.enqueue`)
**Symptom:** `jobs.enqueue(kind)` throws if the handler for `kind` is not registered; the clone job swallows that error when enqueuing indexing.
**Cause:** `registerCloneJobHandler` / `registerIndexJobHandlers` are called from module `routes.ts`.
**Fix / status:** keep in mind when adding job kinds or disabling modules.

### 2026-11-21 — DB schema and contracts cover all future milestones
**Where:** `server/src/db/schema/ci.ts:14` (`ciRuns`), `server/src/db/schema/eval.ts:7` (`evalCases`), `server/src/db/schema/context.ts:120` (`onboarding`), `server/src/db/schema/reviews.ts:57` (`prBrief`), `server/src/db/schema/ops.ts:41` (`digests`), `server/src/db/schema/ops.ts:29` (`installedPlugins`), `server/src/db/schema/runs.ts:42` (`multiAgentRuns`), `server/src/db/schema/knowledge.ts:31` (`conventions`)
**Symptom:** tables like `ci_runs`, `eval_*`, `onboarding`, `pr_brief`, `digests`, `installed_plugins`, `multi_agent_runs`, `conventions` are never referenced by modules; contracts `brief`, `eval-ci`, `why`, `productionize` are unused; `src/prompts/onboarding.system.md` exists before M5.
**Cause:** the starter ships the full schema so milestones only add modules.
**Fix / status:** expected. Do not delete them as dead code.

### 2026-11-21 — README says LLM calls go "via OpenRouter", code has three providers
**Where:** `server/src/platform/container.ts:165` (`Container.llm`)
**Symptom:** `container.llm()` resolves `openai`, `anthropic` or `openrouter` by the agent's provider.
**Fix / status:** trust the code; the README sentence is a simplification.

### 2026-11-21 — `.gitignore` mentions a missing `agent-runner/`
**Where:** `.gitignore:5` (`!agent-runner/dist/`)
**Cause:** the CI runner package returns in milestone M6 (Export to CI).
**Fix / status:** expected.

### 2026-11-22 — PR-list SCORE and FINDINGS use different bases
**Where:** `server/src/modules/pulls/routes.ts:121` (`latestReviewByPr`), `server/src/modules/pulls/findings.ts:39` (`pickLatestRunPerAgent`)
**Symptom:** with two agents, the list's SCORE ring reflects one agent while FINDINGS sums both.
**Cause:** SCORE = the single newest `kind='review'` row for the PR; FINDINGS = the latest `status='done'` run of each agent, summed (product decision, `server/specs/m1-findings-column.md`). Runs link to findings only via `reviews.run_id` (no FK).
**Do instead:** do not "unify" one into the other without a spec change; to join run → findings use `reviews.run_id`, never `reviews.agent_id`/`created_at`.

### 2026-11-22 — PR list syncs on GET; `/poll` has no client caller; seed review has no run
**Where:** `server/src/modules/pulls/routes.ts:47` (`listPullRequests`), `server/src/modules/polling/routes.ts:20` (`/repos/:id/poll`), `server/src/db/seed.ts:137` (`insert(t.reviews)`)
**Symptom:** you look for the "import PRs" step and find only `POST /repos/:id/poll`. On a fresh seed, PR #482 shows score 61 but no cost and no findings.
**Cause:** `GET /repos/:id/pulls` upserts from GitHub and backfills stats on every read (the client refetches every 60 s). The seed inserts a `review` with no `agent_runs` row and no `run_id`, and cost and findings are built from runs.
**Do instead:** change PR sync in `pulls/routes.ts`, not `polling/`. Do not treat the seed's null cost/findings as a bug. Details: `server/docs/repo-and-pr-ingestion.md`, `server/docs/pr-list-aggregates.md`.

### 2026-11-22 — a `done` run can have no review (DELETE /reviews/:id)
**Where:** `server/src/modules/reviews/routes.ts:135` (`/reviews/:id`), `server/src/modules/pulls/routes.ts:167` (`innerJoin` reviews)
**Symptom:** after deleting a review, the PR list showed FINDINGS `0` instead of the agent's previous result (or «—»).
**Cause:** `DELETE /reviews/:id` removes the review and its findings but leaves the `agent_runs` row `done`; a "latest done run" picked from `agent_runs` alone selects the now-empty run.
**Do instead:** any run-based aggregate that reads review content must inner-join `reviews` on `reviews.run_id = agent_runs.id AND kind = 'review'` before picking the latest run. Cost stays run-based (the money was spent). Test: `server/test/pulls-findings.it.test.ts`.

### 2026-11-28 — clone dirs are shared by every workspace that adds the same repo
**Where:** `server/src/adapters/git/simple-git.ts:124` (`SimpleGitClient.clonePathFor`), `server/src/db/schema/repos.ts:22` (`repos_ws_fullname_uq`)
**Symptom:** deleting a repo's clone on `DELETE /repos/:id` would break the same repo in another workspace.
**Cause:** the clone path is `<cloneDir>/<owner>/<name>` with no workspace segment, while `repos` is unique only per `(workspace_id, full_name)`.
**Do instead:** before removing or rewriting a clone, check that no other `repos` row (any workspace) still has that `owner/name`.

### 2026-11-29 — a review of a PR whose base is not in the clone has an empty diff until the PR page was opened
**Where:** `server/src/modules/reviews/diff-loader.ts:12` (`loadDiff`), `server/src/modules/pulls/routes.ts:233` (`/pulls/:id`)
**Symptom:** a listed PR with a base such as `v5` has 0 rows in `pr_files`, so a run started before its page was opened would review nothing (read from the code and the dev DB, not reproduced).
**Cause:** clones are shallow, `git diff base...head` fails or is empty, and the fallback rebuilds the diff from `pr_files`, which only `GET /pulls/:id` fills.
**Do instead:** open the PR page (or call `GET /pulls/:id`) and check the file list before running a review on such a PR.

### 2026-11-29 — a new LLM step in the review run makes integration suites use the developer's real keys
**Where:** `server/test/reviews.it.test.ts:130` (`appWith`), `server/test/skills.it.test.ts:95`, `server/src/adapters/secrets/local.ts:37` (`LocalSecretsProvider.get`)
**Symptom:** suites that override only `llm.openai` stay green while the intent step resolves `openrouter` with the key from `~/.devdigest/secrets.json` or the environment (read from the code; both suites now override it).
**Cause:** an adapter without an override is built from real secrets, and the step swallows its own errors, so no test fails.
**Do instead:** every `buildApp` in a suite that starts a run passes `secrets: new MockSecretsProvider()` and `github: new MockGitHubClient()`.

### 2026-11-29 — `adapters/mocks.ts` must not import npm-dependent server files
**Where:** `server/src/adapters/mocks.ts:36` (`GitHubFileError` import), `.github/workflows/reviewer-core.yml:45` (`npm ci`)
**Symptom:** a value import from `github/octokit.js` would make reviewer-core tests need `octokit`, which its CI job does not install (read from the workflow, not reproduced).
**Cause:** `reviewer-core/test/run.test.ts` imports the server mocks, and that job installs only `reviewer-core/`.
**Do instead:** put anything the mocks share with a real adapter in a dependency-free file, as `github/file-error.ts` does.

### 2026-11-29 — a run is `done` before its trace row is saved
**Where:** `server/src/modules/reviews/run-executor.ts:324` (`completeAgentRun`), `server/src/modules/reviews/run-executor.ts:370` (`saveRunTrace`), `server/test/intent.it.test.ts:579` (`vi.waitFor`)
**Symptom:** a test that reads `run_traces` right after `waitForPrRuns` found no row in one full integration run, then passed.
**Cause:** `runOneAgent` marks the run `done` first and writes the trace afterwards.
**Do instead:** wait for the `run_traces` row itself, not only for the run status.

### 2026-11-30 — a review without an agent disappears from "per agent" aggregates
**Where:** `server/src/db/schema/reviews.ts:19` (`reviews.agentId`), `server/src/db/seed.ts:137` (seed review), `server/src/modules/reviews/domain/latest-reviews.ts:7` (`pickLatestReviews`)
**Symptom:** the seeded PR showed no findings in Smart Diff, although its Findings tab did.
**Cause:** the seed review has no `agent_id`, and code that grouped by agent skipped it. `reviews.agent_id` has no foreign key, so a deleted agent's review keeps its id (unlike `agent_runs.agent_id`; read from the schema).
**Do instead:** group agent-less reviews explicitly (or reuse `pickLatestReviews`) and test with the seed shape.

## Tool & Library Notes
<!-- Dependency and tooling quirks: name the package and version. -->

### 2026-11-21 — `server/package.json` skip-worktree is a per-developer convention
**Where:** `TESTING.md:83` (`server/package.json is skip-worktree`)
**Symptom:** `TESTING.md` says the file is `skip-worktree`, but `git ls-files -v` shows a normal `H` flag locally.
**Cause:** the flag is local git state, not committed.
**Fix / status:** CI calls `pnpm exec vitest run …` directly, so it does not depend on local scripts.

### 2026-11-22 — `platform/model-router.ts` contains a NUL byte, so grep skips it
**Where:** `server/src/platform/model-router.ts:36` (`hashKey`)
**Symptom:** `grep -n PromptCache platform/model-router.ts` prints nothing; `file` reports `data`.
**Cause:** `hashKey` joins its parts with a raw NUL byte typed into the source (not the `'\0'` escape), so grep treats the file as binary.
**Do instead:** use `grep -a` (or the Grep tool) for this file.

### 2026-11-28 — dependency-cruiser `exclude` silently disables rules on excluded targets
**Where:** `.claude/skills/onion-architecture/assets/dependency-cruiser.cjs:110` (`options.doNotFollow`)
**Symptom:** a rule forbidding `domain/` → `@devdigest/shared` (or → `drizzle-orm` types) never fired, although such imports existed.
**Cause:** modules matched by `options.exclude` (e.g. `^src/vendor/`, `\.d\.ts$`) are dropped from the graph, so no dependency points at them and `to:` rules cannot match.
**Do instead:** put such paths in `doNotFollow`, keep `exclude` for things nothing should depend on (`src/db/migrations`). Verify a new rule with a fixture import before trusting a green run.

### 2026-11-28 — `pnpm typecheck` does not type-check `server/test/**`
**Where:** `server/tsconfig.json:28` (`include: ["src/**/*.ts"]`)
**Symptom:** a test file with a type error passes `pnpm typecheck`; vitest (esbuild) runs it without type-checking too.
**Cause:** the server tsconfig includes only `src/`.
**Do instead:** when a change touches tests or test helpers, also run `pnpm exec tsc --noEmit -p tsconfig.json` with the test files added (e.g. a temporary `tsconfig.test.json` extending it with `"include": ["src", "test"]`), or rely on the tests actually executing the changed paths.

### 2026-11-29 — a route plugin with a second parameter is not a `FastifyPluginAsync`
**Where:** `server/src/modules/repos/index.ts:18` (`createReposModule` → `routes`)
**Symptom:** `app.register(reposRoutes)` fails to type-check (`TS2322 … not assignable to FastifyPluginAsync`) once the plugin is `(app, service) => …`.
**Cause:** Fastify passes plugin *options* as the second argument; a service parameter there is not options.
**Do instead:** keep `routes(app, deps)` a plain function and expose `routes: async (app: FastifyInstance) => routes(app, service)` from the module factory; register that in `src/composition.ts`.

### 2026-11-29 — `import type` cycles still fail `pnpm arch:check` (`no-circular`)
**Where:** `server/.dependency-cruiser.cjs:126` (`tsPreCompilationDeps`), `server/src/modules/reviews/runtime.ts:8` (`ReviewsRuntime`)
**Symptom:** a shared type exported from `reviews/service.ts` and imported by `run-executor.ts` (which `service.ts` imports) is a cycle for dependency-cruiser, although `tsc` accepts it and the JS has no import.
**Cause:** `tsPreCompilationDeps: true` makes type-only imports edges of the graph.
**Do instead:** put a type shared by two files that import each other in its own file (or in `application/ports.ts`), not in either of them.

### 2026-11-29 — `fflate` `unzipSync` trusts the size the zip declares
**Where:** `server/src/modules/skills/infrastructure/zip-archive.reader.ts:77` (`readEntry`)
**Symptom:** a size limit checked on the declared `originalSize` does not protect against a zip bomb, and a false size truncates the output silently.
**Cause:** fflate 0.8.3 `unzipSync` inflates into a buffer of the declared size.
**Do instead:** for untrusted archives use the streaming `Inflate` with small input chunks, count the real output and stop at the limit, as `readEntry` does.

### 2026-11-29 — `db:generate` does not clean data before a new unique index
**Where:** `server/src/db/migrations/0012_low_ronan.sql:3` (`DO $$` dedupe block), `server/test/skills-name-migration.it.test.ts`
**Symptom:** a generated `CREATE UNIQUE INDEX` fails to apply on any DB that already holds duplicates.
**Cause:** drizzle-kit emits only the schema change.
**Do instead:** hand-add the dedupe statement before the index in the new (not yet applied) SQL file, and test it by applying the earlier migrations, inserting duplicates, then applying the new one, as the test does.

### 2026-11-29 — a zod response schema drops unknown fields and 500s on a type mismatch
**Where:** `server/src/modules/agents/routes.ts:97` (`schema.response`)
**Symptom:** after adding `schema.response`, a field disappears from the JSON, or the route answers 500.
**Cause:** `fastify-type-provider-zod` `createSerializerCompiler` `safeParse`s the raw handler result.
**Do instead:** make the schema cover every field the client reads, use `z.date()` for a `Date` value, and assert the fields in an integration test.

### 2026-11-29 — the openai SDK `timeout` stops counting once response headers arrive
**Where:** `reviewer-core/src/llm/openrouter.ts:78` (`OpenRouterProvider` constructor, `timeout`)
**Symptom:** the 90 s limit does not bound a response whose headers came early and whose body is slow.
**Cause:** openai 4.104.0 `fetchWithTimeout` (`core.js`) clears the timer as soon as `fetch` resolves. This narrows the reviewer-core insight "`OpenRouterProvider` ignores the per-request `timeoutMs`", which says a long generation is cut at 90 s.
**Do instead:** do not rely on it as a total deadline; bound the answer with `maxTokens`, or pass an abort signal if a hard limit is needed.

### 2026-11-29 — type-checking `server/test` shows errors that predate your change
**Where:** `server/test/prompt-callers.test.ts:29`, `server/test/settings-test-connection.test.ts:4`, `server/test/repo-intel-facade-degraded.test.ts:112`
**Symptom:** with `"include": ["src", "test"]`, `tsc` fails in five files (also `adapters.test.ts`, `agents-versions.it.test.ts`).
**Cause:** tests are never type-checked (see "`pnpm typecheck` does not type-check `server/test/**`").
**Do instead:** read the output for the files you touched; zero errors overall is not the baseline.

### 2026-11-29 — a failed Drizzle query puts its parameters into the error message
**Where:** `server/src/modules/intent/index.ts:102` (`forReview` catch)
**Symptom:** logging `err.message` after a failed write would print stored author or model text.
**Cause:** drizzle-orm 0.45 `DrizzleQueryError` builds the message as `Failed query: <sql>` plus `params: <values>`.
**Do instead:** where logs must stay free of content, log `err.name` (or an `AppError` message) for unknown errors.

## Recurring Errors & Fixes
<!-- Error message or symptom → cause → exact fix. -->

### 2026-11-22 — API process exits after "Refresh" on the demo repo (any failed job killed it)
**Where:** `server/src/platform/jobs.ts:113` (`JobRunner.enqueue` → `done.catch`), `server/src/modules/repos/service.ts:115` (`RepoService.refresh`), `server/test/jobs-failure.test.ts:36` (`does not leave an unhandled rejection`)
**Symptom:** UI shows "Cannot reach the DevDigest engine at http://localhost:3001"; the last request fails with `ERR_EMPTY_RESPONSE`; the dev terminal ends with simple-git `fatal: repository 'https://github.com/acme/payments-api.git/' not found` and `Node.js v22…`. `tsx watch` stays alive but restarts the API only when a source file's content changes.
**Cause:** a failed job re-throws into its `done` promise, and fire-and-forget callers (`refresh`, `add`) never handle `done`, so Node 22 exits on the unhandled rejection. The seeded `acme/payments-api` is not on GitHub, so its clone always fails; a real repo with a network or auth error failed the same way.
**Do instead:** fixed: `enqueue` now attaches `done.catch(onError)` (default `console.error`), the `jobs` row still records `failed` + error, and `done` still rejects for callers that await it. Never return a rejecting promise from a fire-and-forget API without handling it inside.

### 2026-11-29 — server unit tests that call `buildApp` write to the dev database
**Where:** `server/src/app.ts:90` (`reapStaleRuns`), `server/test/routes-smoke.test.ts:15` (`buildApp`)
**Symptom:** a "hermetic" `pnpm exec vitest run --exclude '**/*.it.test.ts'` can mark running `agent_runs` in the dev DB as failed.
**Cause:** `buildApp` reaps stale runs on boot, and without a `db` override it connects to `DATABASE_URL` or the default dev Postgres.
**Do instead:** run server vitest with `DATABASE_URL=postgres://devdigest:devdigest@127.0.0.1:1/devdigest` when the dev DB must not change (an agent's trial run reported all 269 unit tests passing that way).

### 2026-11-29 — `pnpm arch:check` reports false errors when `node_modules` is a symlink
**Where:** `server/package.json:16` (`arch:check`), `server/.dependency-cruiser-known-violations.json`
**Symptom:** in a scratch copy with `server/node_modules` symlinked to the real folder, a clean tree gave 4 `legacy-routes-no-new-persistence` errors (exit 4); with a real copy of `node_modules` it gave 0 errors.
**Cause:** resolved paths become `../../…/node_modules/…`, so they no longer match the entries `--ignore-known` hides.
**Do instead:** in a copy used for layer checks, `cp -a server/node_modules` instead of linking it (about 250 MB).

### 2026-12-01 — a pattern that looks linear stalls the event loop on 64 KB of author text
**Where:** `server/src/modules/intent/domain/links.ts:54` (`FENCE`), `server/src/modules/intent/domain/links.ts:56` (`IMAGE`)
**Symptom:** 0.3-1.9 s of synchronous matching for `x+$` after a long run, repeated `![` or `<img `, and `~~~~…` followed by U+2028 (the last one was not in the review report).
**Cause:** a part that can run to the end of the text is retried from every position; `.` does not match U+2028, so `.*$` fails there and backtracks even on one line split by `\n`.
**Do instead:** time each pattern on 64 KB of its own opening repeated, with tails `a` and `\u2028`; stop a repeated part at the next opening (`(?:(?!!\[)[^\]\n])*`) or write a loop.

## Session Notes
<!-- Dated wrap-ups: what changed, what is left. 2–3 lines each. -->

## Open Questions
<!-- Unresolved issues. When one is answered, add a new entry in the right section that cites this title. -->

### 2026-11-21 — `server/docker-compose.yml` exposes Postgres on all interfaces
**Where:** `server/docker-compose.yml:13` (`postgres.ports`), `docker-compose.yml:13` (`postgres.ports`)
**Symptom:** the root `docker-compose.yml` binds `127.0.0.1:5432`, but `server/docker-compose.yml` binds `5432:5432` with the well-known password `devdigest/devdigest`.
**Cause:** the security backport (24a8bc4) hardened only the root compose file.
**Fix / status:** open. Either delete the server copy or bind it to loopback too. Use the root file.

### 2026-11-22 — cancelling a running review does not stop it (single-pass or map-reduce)
**Where:** `server/src/modules/reviews/service.ts:87` (`ReviewService.cancelRun`: `runBus.cancel` → `cancelRunIfRunning` → `runBus.complete`), `server/src/platform/sse.ts:79` (`RunBus.complete` → `cancelled.delete`), `server/src/modules/reviews/run-executor.ts:217` (`checkCancelled`), `reviewer-core/src/review/run.ts:164` (`checkCancelled`), `server/src/modules/reviews/repository/run.repo.ts:142` (`completeAgentRun`)
**Symptom:** (found by reading the code, not reproduced) a cancelled run keeps going and later shows `done`, with a review and findings.
**Cause:** `cancelRun` sets the cancel flag, awaits `cancelRunIfRunning`, then immediately calls `runBus.complete`, which deletes the flag. The runner reads the flag only synchronously at chunk checkpoints, so it sees it only if a checkpoint lands inside that one-UPDATE window. Every later checkpoint (all map-reduce chunks, the single-pass one if not yet reached) sees `false`. When the runner finishes, `completeAgentRun` (no `status = 'running'` guard) overwrites `cancelled` with `done`.
**Do instead:** open. Keep the flag until the runner exits (do not clear it in `complete`, or clear it from the executor's `finally`), and guard `completeAgentRun('done')` with `status = 'running'`. Documented in `server/docs/run-events-and-trace.md` (Pitfalls).

### 2026-11-29 — a conventions scan can fail once and the cause is only in the API log
**Where:** `server/src/modules/conventions/infrastructure/llm-convention.extractor.ts:64` (`LlmConventionExtractor.extract`, `maxTokens: 4000`)
**Symptom:** on `pmndrs/zustand` with `deepseek/deepseek-v4-flash`, 1 of 3 scans ended in `conventions_extraction_failed` after tens of seconds; the other two succeeded with the same input.
**Cause:** unknown (the log line was not read). Candidates: JSON truncated at `maxTokens`, the 90 s OpenRouter cut, or a schema miss with `maxRetries: 0`.
**Do instead:** open. Read the `conventions: extraction failed` log line first; raise `maxTokens` to 6000 only if it shows truncated JSON (`specs/m2-conventions.md`).

### 2026-12-01 — the intent evidence reader can mix two PR refreshes
**Where:** `server/src/modules/intent/infrastructure/drizzle-pull-evidence.reader.ts:11` (`DrizzlePullEvidenceReader.load`)
**Symptom:** (read from the code, not reproduced) the PR row and its commits and files may come from different refreshes.
**Cause:** `load` runs three separate statements; the atomic write (`replaceDetail`) only guarantees that each statement sees a whole refresh.
**Fix / status:** open. Read all three in one `repeatable read` transaction.
