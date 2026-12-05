import { SdkError, SdkErrorCode, type CallToolResult, type McpServer, type ServerContext } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { ApiError, ApiUnreachableError } from '../api/client.js';
import type { RunSummary } from '../api/schemas.js';
import { ToolError, toToolResult } from '../errors.js';
import { DATA_NOTICE, enforceBudget, isRunStatus, toRunOutcome, type RunOutcomeOptions, type RunOutcomeRun } from '../format.js';
import { log } from '../log.js';
import { reviewMissingError } from './get-findings.js';
import { RunAgentOnPrOutput, type RunOutcome } from './output-schemas.js';
import {
  agentInput,
  failedRunReason,
  FINDINGS_LIMIT,
  prInput,
  prScoped,
  prScopedError,
  repoInput,
  runTool,
  toolResult,
  type ToolDeps,
} from './shared.js';

export const RUN_AGENT_ON_PR_DESCRIPTION =
  'Review a pull request with one DevDigest AI agent and return the finished verdict, score and findings in one call. ' +
  'Starts the review and waits for it (usually 30 s to a few minutes; uses a paid LLM). If that agent is already ' +
  'reviewing this PR, waits for that run instead of starting a new one. Get `agent` from list_agents. If status is ' +
  '"running", call get_findings later with the returned run_id.';

/** Upper bound for the poll interval while the API answers 429. */
export const MAX_BACKOFF_MS = 30_000;

const RunAgentOnPrInput = z.strictObject({
  repo: repoInput("GitHub repository as 'owner/name', e.g. 'acme/web'."),
  pr: prInput('Pull request number, e.g. 42.'),
  agent: agentInput('Agent name or id from list_agents.'),
});
type RunAgentOnPrInput = z.output<typeof RunAgentOnPrInput>;

export function registerRunAgentOnPr(server: McpServer, deps: ToolDeps): void {
  server.registerTool(
    'run_agent_on_pr',
    {
      title: 'Run a DevDigest review on a PR',
      description: RUN_AGENT_ON_PR_DESCRIPTION,
      inputSchema: RunAgentOnPrInput,
      outputSchema: RunAgentOnPrOutput,
      annotations: {
        title: 'Run a DevDigest review on a PR',
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    (args, ctx) => runTool('run_agent_on_pr', () => runAgentOnPr(deps, args, ctx)),
  );
}

/**
 * `ctx.mcpReq.signal` aborts for two reasons. A client cancel (`notifications/cancelled`) aborts with the client's
 * reason (a string or undefined). A closed connection (stdin EOF) aborts with
 * `new SdkError(SdkErrorCode.ConnectionClosed, 'Connection closed')` (Protocol._onclose in SDK 2.4.0). Only the
 * first cancels the run (A8). The duck-typed `code` check covers a second SDK copy in node_modules.
 */
export function isConnectionClosed(reason: unknown): boolean {
  if (reason instanceof SdkError) return reason.code === SdkErrorCode.ConnectionClosed;
  return (
    typeof reason === 'object' &&
    reason !== null &&
    (reason as { code?: unknown }).code === SdkErrorCode.ConnectionClosed
  );
}

async function runAgentOnPr(deps: ToolDeps, args: RunAgentOnPrInput, ctx: ServerContext): Promise<CallToolResult> {
  const { api, resolver, config, clock } = deps;
  const signal = ctx.mcpReq.signal;

  const repo = await resolver.resolveRepo(args.repo);
  const pull = await resolver.resolvePr(repo.id, repo.full_name, args.pr);
  const agent = await resolver.resolveAgent(args.agent);
  const scope = { repoId: repo.id, repoFullName: repo.full_name, number: args.pr };

  if (signal.aborted) return cancelledResult('before the review started');
  // No signal on the POST: if the client cancels mid-request the run may already exist, and only its id lets us
  // cancel it. Whether the request attaches to an in-flight run or starts one is the server's decision (B2).
  const started = await prScoped(deps, scope, () => api.startReview(pull.id, agent.id));
  const target = started.runs.find((r) => r.agent_id === agent.id) ?? started.runs[0];
  if (!target) {
    throw new ToolError('DevDigest API started no review run.', 'Retry once; if it repeats, check the API terminal.');
  }
  const runId = target.run_id;
  const outcomeOpts: RunOutcomeOptions = {
    responseFormat: 'concise',
    limit: FINDINGS_LIMIT.default,
    includeCost: true,
    attached: target.attached,
  };
  const finish = (outcome: RunOutcome) => {
    const out: RunAgentOnPrOutput = { ...outcome, repo: repo.full_name, pr: args.pr, data_notice: DATA_NOTICE };
    return toolResult(enforceBudget(out));
  };

  const startedAt = clock.now();
  let interval = config.pollMs;
  let lastProgress = -1;
  let lastRun: RunSummary | undefined;
  const warned = new Set<string>();
  const warnOnce = (key: string, message: string, detail?: unknown) => {
    if (warned.has(key)) return;
    warned.add(key);
    log.warn(message, detail);
  };

  try {
    for (;;) {
      signal.throwIfAborted();
      let runs: RunSummary[] | undefined;
      try {
        runs = await api.listRuns(pull.id, { signal });
        interval = config.pollMs;
      } catch (err) {
        if (signal.aborted) throw err;
        if (err instanceof ApiError && err.status === 429) {
          // Shared 120/min limit with the web UI: back off and keep waiting.
          interval = Math.min(interval * 2, MAX_BACKOFF_MS);
          warnOnce('429', `run ${runId}: rate limited while polling; backing off`);
        } else if (err instanceof ApiUnreachableError || (err instanceof ApiError && err.status >= 500)) {
          // Transient: keep polling until max wait; the run lives on in the API either way.
          warnOnce('transient', `run ${runId}: poll failed, retrying until max wait`, err.message);
        } else {
          throw prScopedError(deps, scope, err);
        }
      }

      const run = runs?.find((r) => r.run_id === runId);
      if (run) lastRun = run;
      if (run && isRunStatus(run.status) && run.status !== 'running') {
        if (run.status === 'failed') {
          throw new ToolError(
            `Review run ${runId} failed: ${failedRunReason(run.error)}.`,
            'If this is an API key or quota error, set the LLM key in DevDigest Settings, then call run_agent_on_pr again.',
          );
        }
        if (run.status === 'cancelled') {
          return finish({
            ...toRunOutcome({ ...run, status: 'cancelled' }, null, outcomeOpts),
            next: 'The run was cancelled. Call run_agent_on_pr again to start a new review.',
          });
        }
        const reviews = await prScoped(deps, scope, () => api.listReviews(pull.id, {}, { signal }));
        const review = reviews.find((r) => r.run_id === runId && r.kind === 'review');
        if (!review) throw reviewMissingError(runId, repo.full_name, args.pr);
        return finish(toRunOutcome({ ...run, status: 'done' }, review, outcomeOpts));
      }
      if (runs && !run) warnOnce('missing', `run ${runId} is not in the PR's run list yet; still waiting`);
      if (run && !isRunStatus(run.status)) {
        // Null or unknown status: treat as running until max wait (the server owns the lifecycle).
        warnOnce('status', `run ${runId} has an unknown status; treating it as running`, run.status);
      }

      const elapsed = clock.now() - startedAt;
      if (elapsed >= config.maxWaitMs) {
        const base: RunOutcomeRun = {
          run_id: runId,
          status: 'running',
          agent_name: lastRun?.agent_name ?? target.agent_name,
          agent_id: lastRun?.agent_id ?? target.agent_id,
          duration_ms: null,
          cost_usd: lastRun?.cost_usd ?? null,
        };
        return finish({
          ...toRunOutcome(base, null, outcomeOpts),
          next: `Call get_findings with repo='${repo.full_name}', pr=${args.pr}, run_id='${runId}' in a minute or two.`,
        });
      }

      lastProgress = await sendProgress(ctx, elapsed, config.maxWaitMs, lastProgress);
      await clock.sleep(Math.min(interval, config.maxWaitMs - elapsed), signal);
    }
  } catch (err) {
    if (!signal.aborted) throw err;
    return onAbort(deps, runId, target.attached, signal.reason);
  }
}

/** Sends `notifications/progress` only when the client asked for it (progress token). Returns the last progress sent. */
async function sendProgress(ctx: ServerContext, elapsedMs: number, maxWaitMs: number, last: number): Promise<number> {
  const progressToken = ctx.mcpReq._meta?.progressToken;
  if (progressToken === undefined) return last;
  const progress = Math.floor(elapsedMs / 1000);
  if (progress <= last) return last; // progress must increase between notifications
  try {
    await ctx.mcpReq.notify({
      method: 'notifications/progress',
      params: { progressToken, progress, total: Math.floor(maxWaitMs / 1000), message: `Review running (${progress} s)` },
    });
  } catch (err) {
    log.warn('could not send a progress notification', err instanceof Error ? err.message : err);
  }
  return progress;
}

/**
 * Client cancel → best-effort `POST /runs/:id/cancel`, but only for a run this call started. An attached run
 * (`attached: true`) may belong to another client or the web UI, so only the wait stops (D6). Connection closed →
 * leave the run alone (A8): it finishes on the server and get_findings can read it later. The SDK drops the result
 * of an aborted request either way.
 */
async function onAbort(deps: ToolDeps, runId: string, attached: boolean, reason: unknown): Promise<CallToolResult> {
  if (isConnectionClosed(reason)) {
    log.info(`connection closed while waiting for run ${runId}; the run keeps going on the server`);
  } else if (attached) {
    log.info(`client cancelled the wait for attached run ${runId}; the run was not started here, so it keeps going`);
  } else {
    try {
      await deps.api.cancelRun(runId);
      log.info(`run ${runId} cancelled after the client cancelled the request`);
    } catch (err) {
      log.warn(`could not cancel run ${runId}`, err instanceof Error ? err.message : err);
    }
  }
  return cancelledResult(`while waiting for run ${runId}`);
}

function cancelledResult(when: string): CallToolResult {
  return toToolResult(
    new ToolError(`The request was cancelled ${when}.`, 'Call get_findings to check the latest reviews of this PR.'),
  );
}
