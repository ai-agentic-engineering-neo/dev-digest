# Backend refactoring backlog

Fixes the places where the backend loses data or reports a false success, then moves the older modules to the structure in the `onion-architecture` skill (`.claude/skills/onion-architecture/SKILL.md`). Covers `server/` and `reviewer-core/`. Nothing here is started.

- Do the items in order. One item is one PR, unless it says otherwise.
- Bug fixes and code moves go in separate PRs.
- Write the missing test first, then change the code.
- Every PR passes `pnpm typecheck`, `pnpm check:layers` and all tests. For a `reviewer-core` change, run its tests too.
- After removing import violations, run `pnpm check:layers:update` and update `layer-map.md` in the skill.
- When an item is done, remove it here and correct the docs and `INSIGHTS.md` entries that described the old behavior.
- ✔ = reproduced in a test copy on 2026-12-20. Everything else comes from reading the code. Sizes (S, M, L) are estimates. Violation counts were taken on 2026-12-20.

## Phase 1: wrong results and lost money

These change behavior.

### 1. Cancel really cancels (M) ✔

- **Problem:** a cancelled run keeps going and flips back to `done`. `RunBus.complete` deletes the cancel flag right after `cancelRun` sets it, and `completeAgentRun` overwrites any status. Queued agents still start.
- **Fix:**
  - `platform/sse.ts`: `complete` keeps the flag. The executor releases it when the run really ends. Set it only if the run was still `running`.
  - `run-executor.ts`: check again right after `reviewPullRequest` returns. A single-pass review has only one check, before its only model call.
  - `run.repo.ts`: `done` and `failed` never overwrite `cancelled`.
- **Tests:** cancel during the model call, cancel a queued agent, cancel and then fail to load the diff, and a `RunBus` unit test.
- **Docs:** the status table and "Known problem" in `review-run-lifecycle.md`.
- **Not included:** the model call in progress still finishes and is billed. Stopping it needs an `AbortSignal` in `StructuredRequest`, in both copies of `@devdigest/shared`.

### 2. No review on an empty diff (S) ✔

- **Problem:** with no diff, the model is still called, and the run ends as `done` with score 100 and marks the PR as reviewed.
- **Fix:** fail the run with a clear reason when the diff has no files. Log when `diff-loader.ts` uses the saved files instead of `git diff`: today the error is dropped.

### 3. Complete diffs (M) ✔

- **Problem:** clones have depth 1 and the PR head is never fetched, so `git diff base...head` fails and reviews use the saved `pr_files`. Those stop at 100 files, and files without a patch are skipped without a word.
- **Fix:** load every page in `listFiles` and `listCommits`. Review a PR with skipped files anyway, with a visible warning that names them (decided 2026-12-20).
- **Reproduced:** the failing `git diff`. The 100-file limit comes from the code.

### 4. Finish a run in one transaction (M, after item 1) ✔

- **Problem:** the review, findings, reviewed commit, run and trace are five separate writes. If saving the trace fails, a paid, successful run becomes `failed` and its cost is lost.
- **Fix:** one repository method saves the first four in a transaction, and only if the run is still `running`. Save the trace afterwards, so it can't fail the run.
- **Tests:** a failure at each write.

### 5. PR refresh in one transaction (M) ✔

- **Problem:** `GET /pulls/:id` deletes and re-inserts files and commits without a transaction. Parallel requests store duplicate files, and a review can read a half-empty list. The new commit SHA isn't saved, so the review is recorded against the old commit. A database error is logged as a GitHub problem.
- **Fix:** one repository method that locks the PR row, replaces files and commits and updates the PR, including `head_sha`. Keep the GitHub call outside it, and catch only GitHub errors.
- Create `pulls/repository.ts` for this. Item 12 builds on it.

### 6. Safe errors (S) ✔

- **Problem:** an `agentId` that isn't a uuid returns 500 with the SQL text. Any unexpected database error does the same.
- **Fix:** send a generic message for 5xx and keep the details in the log. Give Fastify's own 4xx errors a proper code. Make `agentId` a uuid in both copies of the contract, and move the body into the route schema. An empty body must still work.

### 7. Keep stored keys (S) ✔

- **Problem:** `LocalSecretsProvider` treats an unreadable file as empty. After a typo in the file, saving one key deletes the others.
- **Fix:** treat only a missing file as empty, and throw a `ConfigError` for anything else. Write to a temp file, rename it, then update the cache.

### 8. Re-sync tells the truth (M)

- **Problem:** the default branch is always stored as `main`, so re-sync never works for other repos. `resyncRepo` returns the failure, but the job handler drops it and the job counts as done. `POST /repos/:id/refresh` only fetches, so the index doesn't move forward either.
- **Fix:** save the real branch after cloning, let the job fail when the sync fails, and make refresh advance the clone.

## Phase 2: structure, cheapest first

These don't change behavior, except where marked. From 61 known violations down to about 24, all in `repo-intel`.

### 9. Cleanup (S, 4 violations)

- Remove the barrels nobody imports: `adapters/index.ts` and `modules/repo-intel/index.ts`.
- Remove `RunBus.isComplete` and `GITHUB_TOKEN_SECRET`, which have no callers, and the unused `@fastify/autoload` package.
- Replace the NUL byte in `adapters/depgraph/index.ts`, `repo-intel/pipeline/repo-map.ts` and `platform/model-router.ts` with the `\0` escape. It makes search tools skip these files.
- Move `SUPPORTED_EXT` and `MAX_SIGNATURE_CHARS` from `repo-intel/constants.ts` to `platform/`.
- Keep `model-router.ts`, `trace-builder.ts`, `prompts.ts` and the empty milestone parts. They look like scaffolding: ask before removing any.

### 10. `workspace` (S, 2 violations)

- The reference module. Its code is in the skill's `examples.md`.
- There is no test for `GET /workspace`: add one first. Then give the ❌ snippet in `examples.md` a new source.

### 11. `agents`, then `repos` (S each, 2 PRs, 8 violations)

- `agents` needs only its repository and `llm`. `agents-versions.it.test.ts` builds the service from a fake container, so it changes too.
- `repos` needs its repository, `jobs` and `git`. Move the job names to `modules/_shared/constants.ts` and parse the job payload.
- **Separate PR, changes behavior:** save an agent and its version in one transaction. Make `setSkills` one too.

### 12. `pulls` and `polling` (L, 2-3 PRs, 5 violations, after item 5)

- Both contain the same PR sync, and the copies have drifted: only one sets `openedAt`, and neither updates `base`. Use one service and one repository.
- Order: reads first, then the sync, then comments.
- Tests to keep green: the PR list tests in `reviews.it.test.ts`, the comment tests, and the poll test in `integration.it.test.ts`.
- **Separate PR, changes behavior:** upsert all PRs in one statement, and update `base`, `branch` and `openedAt`.
- This closes the biggest blind spot of `check:layers`: 18 lines in `pulls/routes.ts` use `container.db`.

### 13. `settings` (S-M, 5 violations)

- A repository and a service, including `feature-models.ts`.
- Keep the rule that a key is tested before it is saved.

### 14. `reviews` (L, 3 PRs, 13 violations, after items 1, 2 and 4)

1. Split `run-executor.ts` (437 lines): run loop, prompt context, trace. Move the formatting rules to `helpers.ts` with tests, and keep the prompt text identical.
2. Replace `Container` with ports, starting with `findings.ts` and `diff-loader.ts`.
3. **Changes behavior:** move the live log to the service, as in the skill's `examples.md`. Check the workspace for events, trace and cancel. End the stream for unknown and finished runs, and free the event buffers.

## Phase 3: reliability and speed

### 15. LLM adapters (M)

- Timeouts only stop waiting, not the request. The SDK's retries multiply with ours, up to 12 calls for one attempt. Use the SDK's `timeout` and `maxRetries`, as `OpenRouterProvider` does.
- Share the "ask, parse, ask again" loop that the three providers repeat. Write tests for all three first.
- Report a reply cut off at the token limit, instead of asking again.
- Check a likely bug: Anthropic's second attempt sends plain text after a `tool_use` block, where the API expects a `tool_result`.

### 16. GitHub adapter (S-M)

- Posting a comment is retried, so it can be posted twice. No retries on writes.
- Turn GitHub errors into `ExternalServiceError`, after the retries. Today an expired token gives a 500 or a 400.

### 17. Jobs after a restart (S)

- At startup, mark `queued` and `running` jobs as `failed` with a reason, as we do for reviews.

### 18. Indexes (S, one generated migration)

- Add `findings(review_id)`, `reviews(pr_id, created_at)`, `agent_runs(pr_id, ran_at)`, `pr_files(pr_id)` and `pr_commits(pr_id)`.
- The gain is small at today's size.

### 19. Safe re-indexing (L)

- The old index is deleted before the new one is ready, so a crash leaves it empty while its state still says `full`.
- Parse and build the graph first, then replace everything in one transaction, with a lock per repo.
- The time limits barely work either: the total budget is checked only while files are being queued, and the per-file limit can't interrupt parsing.

## Not planned

- Converting `repo-intel` to ports: the most work for the least gain, while other modules use it through its facade.
- Response schemas on every route: add them when a module is converted.
- Auth or JWT, BIGINT ids, Postgres enum types, soft deletes and pagination of the PR list. The general skills suggest them, but they don't fit this project.

## Small finds

Do these when you touch the file:

- `sliceDiff` in `reviewer-core` matches `src/a.tsx` when it looks for `src/a.ts`. It only affects map-reduce reviews.
- `reviewsForPull` in `reviews/service.ts` loads each agent separately just for its name.
- `reviews/findings.ts` answers 500 instead of 404 if the finding was deleted in the meantime.
- `AgentsService.listModels` returns an empty list for any error and logs nothing.
- `db/seed.ts` creates agents without a first version, so their original prompt is missing from the history.
