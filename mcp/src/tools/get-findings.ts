import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { SEVERITIES, type ReviewRecord, type RunSummary } from '../api/schemas.js';
import { ToolError } from '../errors.js';
import { DATA_NOTICE, enforceBudget, isRunStatus, toRunOutcome, type RunOutcomeOptions } from '../format.js';
import { log } from '../log.js';
import { GetFindingsOutput, ResponseFormat, type RunOutcome } from './output-schemas.js';
import {
  agentInput,
  failedRunReason,
  FINDINGS_LIMIT,
  prInput,
  prScoped,
  type PrScope,
  repoInput,
  runTool,
  toolResult,
  type ToolDeps,
} from './shared.js';

export const GET_FINDINGS_DESCRIPTION =
  'Get the verdict and findings of finished DevDigest reviews for a pull request, without running a new review (no ' +
  'LLM cost). Pass run_id from run_agent_on_pr to read or resume that run; omit it to get the latest review of each ' +
  'agent. Narrow with severity and limit; use response_format "detailed" for fix suggestions.';

const GetFindingsInput = z.strictObject({
  repo: repoInput("Repository as 'owner/name'."),
  pr: prInput('Pull request number.'),
  run_id: z
    .guid()
    .optional()
    .describe('Run id returned by run_agent_on_pr. Omit for the latest review of each agent.'),
  agent: agentInput('Only this agent (name or id from list_agents).').optional(),
  severity: z.enum(SEVERITIES).optional().describe('Minimum severity to include. Omit for all.'),
  limit: z
    .number()
    .int()
    .min(1)
    .max(FINDINGS_LIMIT.max)
    .default(FINDINGS_LIMIT.default)
    .describe('Max findings per review.'),
  response_format: ResponseFormat.default('concise').describe("'detailed' adds suggestions and longer rationale."),
});
type GetFindingsInput = z.output<typeof GetFindingsInput>;

export function registerGetFindings(server: McpServer, deps: ToolDeps): void {
  server.registerTool(
    'get_findings',
    {
      title: 'Get DevDigest review findings',
      description: GET_FINDINGS_DESCRIPTION,
      inputSchema: GetFindingsInput,
      outputSchema: GetFindingsOutput,
      annotations: { title: 'Get DevDigest review findings', readOnlyHint: true, openWorldHint: false },
    },
    (args) => runTool('get_findings', () => getFindings(deps, args)),
  );
}

async function getFindings(deps: ToolDeps, args: GetFindingsInput) {
  const repo = await deps.resolver.resolveRepo(args.repo);
  const pull = await deps.resolver.resolvePr(repo.id, repo.full_name, args.pr);
  const agent = args.agent === undefined ? undefined : await deps.resolver.resolveAgent(args.agent);
  const scope = { repoId: repo.id, repoFullName: repo.full_name, number: args.pr };
  const opts: RunOutcomeOptions = {
    responseFormat: args.response_format,
    severity: args.severity,
    limit: args.limit,
    includeCost: false,
  };

  let results: RunOutcome[];
  let hint: string | undefined;
  if (args.run_id === undefined) {
    // Which review counts as "latest" is the server's rule (B1); the agent filter is an identity match.
    const reviews = await prScoped(deps, scope, () => deps.api.listReviews(pull.id, { latest: 'per-agent' }));
    results = reviews
      .filter((r) => agent === undefined || r.agent_id === agent.id)
      .map((r) => toRunOutcome(reviewAsRun(r), r, opts));
    if (results.length === 0) hint = `No reviews yet for ${repo.full_name}#${args.pr}. Call run_agent_on_pr to review it.`;
  } else {
    const runId = args.run_id.toLowerCase();
    const runs = await prScoped(deps, scope, () => deps.api.listRuns(pull.id));
    const run = runs.find((r) => r.run_id.toLowerCase() === runId);
    if (!run) {
      throw new ToolError(
        `Run '${args.run_id}' does not belong to ${repo.full_name}#${args.pr}.`,
        'Omit run_id for the latest reviews, or pass the run_id that run_agent_on_pr returned.',
      );
    }
    if (agent !== undefined && run.agent_id !== agent.id) {
      results = [];
      hint = `Run '${run.run_id}' was not made by agent '${agent.name}'. Omit agent to read it.`;
    } else {
      results = [await outcomeForRun(deps, scope, pull.id, run, opts)];
    }
  }

  const out: GetFindingsOutput = { repo: repo.full_name, pr: args.pr, results, data_notice: DATA_NOTICE };
  if (hint !== undefined) out.hint = hint;
  return toolResult(enforceBudget(out));
}

/**
 * A review from `?latest=per-agent` is finished by definition. `run_id` comes from the review; a review without a
 * run (legacy rows) falls back to the review id so the field stays a non-empty string. Duration and cost are not
 * on the review (cost is omitted from get_findings anyway).
 */
function reviewAsRun(r: ReviewRecord) {
  return {
    run_id: r.run_id ?? r.id,
    status: 'done' as const,
    agent_name: r.agent_name ?? null,
    agent_id: r.agent_id,
    duration_ms: null,
    cost_usd: null,
  };
}

async function outcomeForRun(
  deps: ToolDeps,
  scope: PrScope,
  prId: string,
  run: RunSummary,
  opts: RunOutcomeOptions,
): Promise<RunOutcome> {
  if (!isRunStatus(run.status) || run.status === 'running') {
    // A null or unknown status is shown as running: the server owns the lifecycle, the model can ask again.
    if (!isRunStatus(run.status)) log.warn(`run ${run.run_id} has an unknown status; reporting it as running`, run.status);
    return { ...toRunOutcome({ ...run, status: 'running' }, null, opts), next: 'Call get_findings again in a minute.' };
  }
  if (run.status === 'failed') {
    const reason = failedRunReason(run.error);
    return {
      ...toRunOutcome({ ...run, status: 'failed' }, null, opts),
      next: `The run failed: ${reason}. If this is an API key or quota error, set the LLM key in DevDigest Settings, then call run_agent_on_pr again.`,
    };
  }
  if (run.status === 'cancelled') {
    return {
      ...toRunOutcome({ ...run, status: 'cancelled' }, null, opts),
      next: 'Call run_agent_on_pr to start a new review.',
    };
  }
  const reviews = await prScoped(deps, scope, () => deps.api.listReviews(prId));
  const review = reviews.find((r) => r.run_id?.toLowerCase() === run.run_id.toLowerCase() && r.kind === 'review');
  if (!review) throw reviewMissingError(run.run_id, scope.repoFullName, scope.number);
  return toRunOutcome({ ...run, status: 'done' }, review, opts);
}

/** A run is `done` but the API has no review for it (should not happen: the review is written before `done`). */
export function reviewMissingError(runId: string, repoFullName: string, pr: number): ToolError {
  return new ToolError(
    `Review run ${runId} finished, but DevDigest returned no review for it.`,
    `Call get_findings with repo='${repoFullName}', pr=${pr} (without run_id) for the latest reviews; if this repeats, check the API terminal.`,
  );
}
