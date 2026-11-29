# Review execution

What happens from `POST /pulls/:id/review` until the review, findings, cost and score are
in the database. How PRs and diffs get in first: [repo-and-pr-ingestion.md](repo-and-pr-ingestion.md).
Live progress and the trace: [run-events-and-trace.md](run-events-and-trace.md). What the engine
does inside `reviewPullRequest`: [`../../reviewer-core/docs/review-engine.md`](../../reviewer-core/docs/review-engine.md).

## The sequence

```mermaid
sequenceDiagram
  participant UI as client
  participant R as POST /pulls/:id/review
  participant S as ReviewService
  participant X as ReviewRunExecutor (background)
  participant I as intent facade
  participant E as reviewer-core reviewPullRequest
  participant DB as Postgres
  UI->>R: { agentId } or { all: true }
  R->>S: resolveTargets → runReview
  S->>DB: insert agent_runs (status 'running') per agent
  S-->>UI: { runs: [{run_id, agent_id, agent_name}], reviews: [] }
  S-)X: executeRuns (not awaited)
  X->>X: loadDiff once (git diff → pr_files fallback)
  X->>I: forReview once, 45 s deadline
  I-->>X: intent slot, or null (run goes on without it)
  loop each agent, one after another
    X->>X: resolve provider, build callers / repo map / rank note / skills
    X->>E: reviewPullRequest(...)
    E-->>X: grounded review + tokens + cost
    X->>DB: insert reviews + findings, markReviewed(head_sha)
    X->>DB: completeAgentRun('done') + saveRunTrace
  end
```

## 1. Request and targets

- The route has its own rate limit of 10 per minute, since every call can fan out into LLM
  calls. The body is parsed by hand with `RunRequest.parse(req.body ?? {})`, so an empty body is
  allowed: `server/src/modules/reviews/routes.ts:27` (`/pulls/:id/review`).
- `resolveTargets`: `all: true` → every **enabled** agent; `agentId` → that agent (404 if
  missing); neither → `invalid_run_request` 400:
  `server/src/modules/reviews/service.ts:64` (`ReviewService.resolveTargets`).

## 2. Runs are created first, executed later

`runReview` creates one `agent_runs` row per agent **before** any work, so the client gets
`run_id`s at once and can subscribe to events. It then fires `executeRuns` with `void … .catch()`
and returns: `server/src/modules/reviews/service.ts:121` (`ReviewService.runReview`). The row
starts as `status: 'running'`: `server/src/modules/reviews/repository/run.repo.ts:117` (`createAgentRun`).

This is fire-and-forget, not JobRunner. Nothing persists the queue: a restart loses in-flight
runs, and the boot reaper marks them failed (see [run-events-and-trace.md](run-events-and-trace.md)).

## 3. Shared pre-work: the diff, then the intent

`executeRuns` loads the diff **once** for all agents:
`server/src/modules/reviews/run-executor.ts:65` (`ReviewRunExecutor.executeRuns`).

- `loadDiff` tries `git diff base...head` on the clone. An error or an empty diff falls through to
  `diffFromPrFiles`, which glues the stored `pr_files.patch` rows into a synthetic unified diff:
  `server/src/modules/reviews/diff-loader.ts:12` (`loadDiff`),
  `server/src/modules/reviews/diff-loader.ts:33` (`diffFromPrFiles`).
- If the diff cannot load at all, `failAll` marks **every** queued run `failed` with the error
  text and saves a trace from the buffered log: `server/src/modules/reviews/run-executor.ts:85` (`failAll`).

### The intent step

After the diff, the executor asks for the PR intent **once** for the whole set of runs, so every
agent gets the same snapshot: `server/src/modules/reviews/run-executor.ts:119` (`deriveIntent`).

- It goes through the `ReviewIntent` port (`server/src/modules/reviews/application/ports.ts:81`),
  which `composition.ts` fills with the intent module's facade: `server/src/composition.ts:81`
  (`intent`). Without a wired port the step does not run:
  `server/src/modules/reviews/run-executor.ts:176` (`deriveIntent`).
- The facade runs `EnsurePrIntent` in `if_changed` mode:
  `server/src/modules/intent/index.ts:75` (`forReview`). It reads the linked documents and issues,
  then reuses the stored intent when the hash of all inputs is unchanged, or when GitHub is
  unreachable and the inputs known before any GitHub call are unchanged. Otherwise it makes one
  model call and stores the result:
  `server/src/modules/intent/application/ensure-pr-intent.ts:152` (`compute`).
- "GitHub is unreachable" means every attempted linked read is `unavailable`, or one that is now
  `unavailable` was `used` in the stored intent:
  `server/src/modules/intent/domain/staleness.ts:46` (`isGitHubUnreachable`). Only reads actually
  made count as attempted: not `skipped_limit` entries, documents `unsupported` by their extension
  (`server/src/modules/intent/application/ensure-pr-intent.ts:285`, `notRead`) or `not_fetched`
  ones. A source that was `used` counts as lost only if it is now `unavailable`, not on another
  answer such as `not_found`.
- The executor passes the diff's files and their hunks. They stand in only while the PR has no
  stored `pr_files` rows: `server/src/modules/reviews/helpers.ts:97` (`changedFilesOf`),
  `server/src/modules/intent/domain/evidence.ts:100` (`effectiveFiles`).
- The step never fails a run. On an error, or after `INTENT_DEADLINE_MS = 45_000`
  (`server/src/modules/reviews/constants.ts:15`), the run log gets an `info` line and the review
  goes on without an intent: `server/src/modules/reviews/run-executor.ts:168` (`deriveIntent`).
  The deadline does not cancel the computation behind it (`server/src/platform/resilience.ts:13`,
  `withTimeout`).

The log lines are listed in [run-events-and-trace.md](run-events-and-trace.md#intent-lines).

## 4. Per agent, sequentially

Agents run in a `for … await` loop, one after another, not in parallel. A failure in one
agent is caught and logged; the next agent still runs:
`server/src/modules/reviews/run-executor.ts:121` (`for (const { agent, runId } of jobs)`).

Inside `runOneAgent` (`server/src/modules/reviews/run-executor.ts:206`):

1. **Provider.** `container.llm(agent.provider)` throws when the key is missing; that becomes a
   failed run: `server/src/modules/reviews/run-executor.ts:227` (`runLog.step`). How providers
   and cost work: [llm-providers-and-cost.md](llm-providers-and-cost.md).
2. **Context built by the server.** Repo-intel context is gated by the per-agent toggle
   `agent.repoIntel !== false`: `server/src/modules/reviews/run-executor.ts:237` (`repoIntelOn`).
   - callers digest from `repoIntel.getCallerSignatures` (10 rows max):
     `server/src/modules/reviews/run-executor.ts:412` (`buildCallersDigest`)
   - repo skeleton from `repoIntel.getRepoMap`, dropped when degraded or empty:
     `server/src/modules/reviews/run-executor.ts:449` (`buildRepoMapDigest`)
   - a one-line note when changed files are in the top 5% by rank, appended to the task line:
     `server/src/modules/reviews/run-executor.ts:469` (`buildRankNote`)
   - every enrichment is best-effort: an error never fails the run. Most turn into a Live Log
     `info` line; `buildRankNote` swallows its error silently (bare `catch { return ''; }`, no log
     line): `server/src/modules/reviews/run-executor.ts:483` (`buildRankNote`).

   Not gated by that toggle: the agent's linked and enabled skills, in the agent's order
   (`server/src/modules/reviews/run-executor.ts:256`, `runSkills.load`), and the intent slot.
3. **Engine call.** `reviewPullRequest` gets the system prompt, model, diff, provider, strategy,
   the optional slots above (spread in only when present), `prDescription` from `pull.body`,
   `intent`, the task line, a `sessionId` of `owner/name#number:agent`, an `onEvent` bridge and
   `checkCancelled`: `server/src/modules/reviews/run-executor.ts:265` (`reviewPullRequest`).
   Agents get the intent slot, not the text of a linked plan: the executor passes no `specs`.
4. **Strategy.** `agent.strategy ?? REVIEW_STRATEGY`, and `REVIEW_STRATEGY` is `'single-pass'`
   (whole diff in one call) on purpose; the engine's own default `'auto'` is not used from the
   studio: `server/src/modules/reviews/constants.ts:12` (`REVIEW_STRATEGY`).

## 5. Persisting the result

On success, in this order:

- `insertReview` with `kind: 'review'`, `agentId`, **`runId`**, verdict, summary and the engine's
  recomputed score: `server/src/modules/reviews/run-executor.ts:296` (`insertReview`).
  `reviews.run_id` is the only link from a run to its findings (no FK).
- `insertFindings` writes only the findings that survived grounding:
  `server/src/modules/reviews/repository/review.repo.ts:29` (`insertFindings`).
- `markReviewed(pull.id, pull.headSha)` sets `last_reviewed_sha`, which drives the list status:
  `server/src/modules/reviews/run-executor.ts:312` (`markReviewed`).
- `countBlockers(keptFindings, agent.ciFailOn)` gives a deterministic blocker count, ignoring the
  model's verdict: `server/src/modules/reviews/run-executor.ts:318` (`countBlockers`).
- The skills that were in the prompt are recorded for the run:
  `server/src/modules/reviews/run-executor.ts:323` (`runSkills.record`).
- `completeAgentRun('done', …)` stores duration, tokens, `cost_usd`, findings count, the grounding
  summary (`"k/n passed"`), score and blockers:
  `server/src/modules/reviews/run-executor.ts:324` (`completeAgentRun`). The intent call's tokens
  and cost are not part of them; they are stored in `pr_intent`.
- `saveRunTrace` then `runBus.complete`: `server/src/modules/reviews/run-executor.ts:370` (`saveRunTrace`).

On failure or cancel, see [run-events-and-trace.md](run-events-and-trace.md#failure-and-cancel).

## 6. After the run: finding actions

`POST /findings/:id/accept|dismiss` sets `accepted_at` / `dismissed_at`. The workspace check goes
through the finding's PR; any other action is `invalid_action` 400:
`server/src/modules/reviews/findings.ts:11` (`actOnFinding`). Accepted or dismissed findings
still count in the PR list totals ([pr-list-aggregates.md](pr-list-aggregates.md)).

## Pitfalls

- With several agents, a slow first agent delays all others. Do not read "fire-and-forget" as
  "parallel".
- The first agent also waits for the intent step, up to the 45 s deadline.
- `reviews.agent_id` and `reviews.run_id` are plain uuids without FKs:
  `server/src/db/schema/reviews.ts:19` (`reviews.agentId`). Deleting an agent leaves its reviews in place.
