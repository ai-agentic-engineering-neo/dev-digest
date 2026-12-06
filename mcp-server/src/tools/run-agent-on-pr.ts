import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { runningResult } from '../compact.js';
import { DEFAULT_WAIT_S, MAX_WAIT_S, MIN_WAIT_S } from '../config.js';
import { ToolError } from '../errors.js';
import { waitForRun } from '../wait.js';
import { failedRunText, resultForRun } from './get-findings.js';
import {
  agentField,
  fail,
  ok,
  prField,
  repoField,
  runResultShape,
  type ToolDeps,
} from './shared.js';

export function registerRunAgentOnPr(server: McpServer, deps: ToolDeps): void {
  server.registerTool(
    'run_agent_on_pr',
    {
      title: 'Run a DevDigest agent review on a PR',
      description:
        'Run one DevDigest reviewer agent on a pull request and wait for the result: verdict, severity counts and findings with file and lines. Use when the user asks to review a PR with a DevDigest agent. Starts a new paid LLM run; waits up to wait_seconds (default 100). If status is "running", call get_findings with the returned run_id later instead of starting another run.',
      inputSchema: {
        repo: repoField,
        pr: prField,
        agent: agentField,
        wait_seconds: z.coerce
          .number()
          .int()
          .min(MIN_WAIT_S)
          .max(MAX_WAIT_S)
          .optional()
          .describe(
            `Max seconds to wait for the run to finish (${MIN_WAIT_S}-${MAX_WAIT_S}, default ${DEFAULT_WAIT_S}). Use a small value in clients with short request timeouts.`,
          ),
      },
      outputSchema: runResultShape,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async (args, extra) => {
      try {
        const { repo, prId } = await deps.resolver.pull(args.repo, args.pr);
        const agent = await deps.resolver.agent(args.agent);

        // Best effort: opening the PR fills its files/diff; without it a review can see an empty diff.
        await deps.api.getPull(prId).catch(() => undefined);

        const runId = await deps.api.startReview(prId, agent.id);

        const progressToken = extra._meta?.progressToken;
        const waitMs = (args.wait_seconds ?? DEFAULT_WAIT_S) * 1000;
        const outcome = await waitForRun(deps.api, prId, runId, {
          waitMs,
          ...deps.wait,
          signal: extra.signal,
          onProgress: async (elapsed, run) => {
            if (progressToken === undefined) return;
            await extra
              .sendNotification({
                method: 'notifications/progress',
                params: {
                  progressToken,
                  progress: Math.round(elapsed / 1000),
                  total: waitMs / 1000,
                  message: `Run ${runId} ${run?.status ?? 'starting'}`,
                },
              })
              .catch(() => undefined);
          },
        });

        const ctx = { repo: repo.full_name, pr: args.pr, agent: agent.name, runId };
        if (!outcome.finished || !outcome.run) return ok(runningResult(ctx));
        if (outcome.run.status !== 'done') throw new ToolError(failedRunText(outcome.run));

        return ok(
          await resultForRun(
            deps,
            { repo: args.repo, pr: args.pr, prId, repoName: repo.full_name, runId },
            outcome.run,
          ),
        );
      } catch (err) {
        return fail(err);
      }
    },
  );
}
