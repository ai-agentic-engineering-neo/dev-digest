# Life of a review run

What happens between clicking "Run review" and seeing the result. For what goes into the prompt, see "Review context" in [`../README.md`](../README.md).

## Steps

1. `POST /pulls/:id/review` picks the agents: one (`agentId`) or all enabled ones (`all: true`).
2. `ReviewService.runReview` creates one `agent_runs` row per agent with status `running`, then returns their ids right away. The client needs the ids to open the live log.
3. `ReviewRunExecutor.executeRuns` continues in the background. The request doesn't wait for it.
4. The PR diff is loaded once and shared by all agents. It comes from the local clone, or from the saved `pr_files` if the clone can't provide it.
5. Agents run one after another, so three agents take about three times as long as one. If one fails, the others still run. If loading the diff fails, all of them fail.
6. For each agent, `runOneAgent` gets the model, adds repo context and calls `reviewPullRequest` in `reviewer-core`.
7. It then saves, in this order: the review, its findings, the PR's `last_reviewed_sha`, the finished run, and the trace. This isn't one transaction.

## Run statuses

| Status | When | Review | Trace | Cost | Error text |
|---|---|---|---|---|---|
| `running` | from creation to the end | no | no | no | no |
| `done` | the agent finished | yes | yes | yes, if known | no |
| `failed` | an error, such as a missing key or a model timeout | no | yes, the log so far | no | yes |
| `failed` after a restart | the API stopped during the run | no | no | no | no |
| `cancelled` | the user cancelled it | no | no | no | no |

`cancelled` can still change afterwards, see "Known problem" below.

## Live log

- `RunLogger` sends each event of a run to the live stream, the run's buffer and the server log.
- `RunBus` keeps the buffers in memory. Someone who opens `GET /runs/:id/events` late gets the earlier events first, then the live ones.
- At the end, the buffer is saved in the run's trace (`run_traces`). The trace doesn't exist before that, so `GET /runs/:id/trace` returns 404 while a run is active.

## Restarts

- Runs live in the API process, so stopping the API ends them.
- On the next start, `reapStaleRunningRuns` marks every `running` row as `failed`. It can't know the reason, so there is no error text.
- This is only correct with a single API instance. A second one would mark the first one's active runs as failed.

## Known problem: cancel

Cancelling marks the row as `cancelled` and closes the live log, but doesn't stop the work. The run continues, saves its result, and its final status replaces `cancelled`. Cause and fix: see the cancel entry in [`../INSIGHTS.md`](../INSIGHTS.md).

## Code

- `src/modules/reviews/`: `routes.ts`, `service.ts`, `run-executor.ts`, `diff-loader.ts`
- `src/platform/`: `sse.ts` (`RunBus`), `run-logger.ts` (`RunLogger`)
