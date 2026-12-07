import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { ApiReview, ApiRunSummary } from '../api-schemas.js';
import { buildRunResult, runningResult, type RunResult, type Severity } from '../compact.js';
import { DEFAULT_LIMIT, MAX_LIMIT } from '../config.js';
import { ToolError } from '../errors.js';
import {
  agentField,
  fail,
  ok,
  prField,
  READ_ONLY,
  repoField,
  runResultShape,
  type ToolDeps,
} from './shared.js';

export interface ReadFindingsInput {
  repo: string;
  pr: number;
  prId: string;
  repoName: string;
  agent?: string | undefined;
  runId?: string | undefined;
  severityMin?: Severity | undefined;
  limit?: number | undefined;
}

function opts(i: ReadFindingsInput) {
  return {
    ...(i.severityMin ? { severityMin: i.severityMin } : {}),
    ...(i.limit !== undefined ? { limit: i.limit } : {}),
  };
}

/** The one read path behind get_findings and run_agent_on_pr (by run_id). */
export async function readRunResult(
  deps: ToolDeps,
  input: ReadFindingsInput & { runId: string },
): Promise<RunResult> {
  const runs = await deps.api.listRuns(input.prId);
  const run = runs.find((r) => r.run_id === input.runId);
  if (!run) {
    const recent = runs
      .slice(0, 5)
      .map((r) => `${r.run_id} · ${r.agent_name ?? 'unknown agent'} · ${r.status ?? 'unknown'}`)
      .join('; ');
    throw new ToolError(
      `Run ${input.runId} not found on PR #${input.pr}. Recent runs: ${recent || 'none'}. Omit run_id and pass agent to read the latest review.`,
    );
  }
  return resultForRun(deps, input, run);
}

export async function resultForRun(
  deps: ToolDeps,
  input: ReadFindingsInput,
  run: ApiRunSummary,
): Promise<RunResult> {
  const ctx = {
    repo: input.repoName,
    pr: input.pr,
    agent: run.agent_name,
    runId: run.run_id,
    ...opts(input),
  };
  if (run.status === 'failed' || run.status === 'cancelled') {
    throw new ToolError(failedRunText(run));
  }
  if (run.status !== 'done') return runningResult(ctx);

  const reviews = await deps.api.listReviews(input.prId);
  const review = reviews.find((r) => r.run_id === run.run_id && r.kind === 'review') ?? null;
  return buildRunResult(review, run, ctx);
}

export function failedRunText(run: ApiRunSummary): string {
  return `Run ${run.run_id} ${run.status}: ${run.error ?? 'no error text'}. Check the model key for ${run.provider ?? 'the provider'} in DevDigest Settings, then retry.`;
}

/** Known simplification: a copy of the server's "latest review per agent" rule (pickLatestReviews). */
export function latestReviewOf(reviews: ApiReview[], agentId: string): ApiReview | null {
  return (
    reviews
      .filter((r) => r.kind === 'review' && r.agent_id === agentId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null
  );
}

export function registerGetFindings(server: McpServer, deps: ToolDeps): void {
  server.registerTool(
    'get_findings',
    {
      title: 'Get findings of a DevDigest review run',
      description:
        "Get the compact verdict and findings of a DevDigest review that already ran on a pull request: severity, file, lines and a short rationale. Use after run_agent_on_pr, or to read an agent's latest finished review of a PR without starting a new run. Pass run_id, or agent to take that agent's latest review.",
      inputSchema: {
        repo: repoField,
        pr: prField,
        agent: agentField.optional(),
        run_id: z.string().uuid().optional().describe('Run id returned by run_agent_on_pr'),
        severity_min: z
          .enum(['CRITICAL', 'WARNING', 'SUGGESTION'])
          .optional()
          .describe('Only findings at or above this severity (default SUGGESTION = all)'),
        limit: z.coerce
          .number()
          .int()
          .min(1)
          .max(MAX_LIMIT)
          .optional()
          .describe(`Max findings to return (default ${DEFAULT_LIMIT})`),
      },
      outputSchema: runResultShape,
      annotations: READ_ONLY,
    },
    async (args) => {
      try {
        if (!args.agent && !args.run_id) {
          throw new ToolError(
            'Pass agent (a name from list_agents) or run_id (from run_agent_on_pr).',
          );
        }
        const { repo, prId } = await deps.resolver.pull(args.repo, args.pr);
        const input: ReadFindingsInput = {
          repo: args.repo,
          pr: args.pr,
          prId,
          repoName: repo.full_name,
          agent: args.agent,
          runId: args.run_id,
          severityMin: args.severity_min,
          limit: args.limit,
        };

        if (args.run_id) return ok(await readRunResult(deps, { ...input, runId: args.run_id }));

        const agent = await deps.resolver.agent(args.agent as string);
        const [reviews, runs] = await Promise.all([
          deps.api.listReviews(prId),
          deps.api.listRuns(prId),
        ]);
        const review = latestReviewOf(reviews, agent.id);
        if (!review) {
          const running = runs.find((r) => r.agent_id === agent.id && r.status === 'running');
          throw new ToolError(
            running
              ? `No finished review by ${agent.name} on ${repo.full_name}#${args.pr} yet; run ${running.run_id} is still running. Call get_findings with run_id=${running.run_id} in 30-60 s.`
              : `No finished review by ${agent.name} on ${repo.full_name}#${args.pr} yet. Start one with run_agent_on_pr.`,
          );
        }
        const run = runs.find((r) => r.run_id === review.run_id) ?? null;
        const result = buildRunResult(review, run, {
          repo: repo.full_name,
          pr: args.pr,
          agent: agent.name,
          ...opts(input),
        });
        const newer = runs.find((r) => r.agent_id === agent.id && r.status === 'running');
        if (newer) {
          const note = `A newer run ${newer.run_id} by ${agent.name} is still running; call get_findings with run_id=${newer.run_id} later.`;
          result.next_step = result.next_step ? `${result.next_step} ${note}` : note;
        }
        return ok(result);
      } catch (err) {
        return fail(err);
      }
    },
  );
}
