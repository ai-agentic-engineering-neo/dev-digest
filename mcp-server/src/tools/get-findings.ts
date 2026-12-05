import { reviewGone, runFailed, toToolResult, unknownRun } from '../errors';
import { resolveAgent, resolvePr, resolveRepo } from '../resolve';
import {
  AgentArg,
  GetFindingsOutput,
  LimitArg,
  OffsetArg,
  PrArg,
  RepoArg,
  RunIdArg,
  SeverityArg,
} from '../schemas';
import { pageText, pickReviews, reviewLine, summarizeReview } from '../select';
import { ok } from './result';
import type { ToolDefinition, ToolDeps } from './types';

const input = {
  repo: RepoArg,
  pr: PrArg,
  run_id: RunIdArg,
  agent: AgentArg.optional(),
  severity: SeverityArg,
  limit: LimitArg,
  offset: OffsetArg,
};

export function getFindingsTool({ api }: ToolDeps): ToolDefinition<typeof input> {
  return {
    name: 'devdigest_get_findings',
    config: {
      title: 'Get the findings of a DevDigest review',
      description:
        'Returns the verdict and findings of a finished DevDigest review of a PR. Use it to read an existing review or after devdigest_run_agent_on_pr timed out (pass its run_id). Without run_id or agent it returns the latest review of each agent.',
      inputSchema: input,
      outputSchema: GetFindingsOutput,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    handler: async ({ repo: repoArg, pr: prNumber, run_id, agent: agentArg, severity, limit, offset }) => {
      try {
        const repo = await resolveRepo(api, repoArg);
        const pr = await resolvePr(api, repo, prNumber);
        const agent = agentArg ? await resolveAgent(api, agentArg, { requireEnabled: false }) : undefined;
        const reviews = await api.listReviews(pr.id);
        const picked = pickReviews(reviews, { runId: run_id, agentId: agent?.id });
        const where = `${repo.full_name}#${prNumber}`;

        if (run_id && picked.length === 0) {
          const runs = await api.listRuns(pr.id);
          const target = runs.find((r) => r.run_id === run_id);
          if (!target) {
            throw unknownRun(
              run_id,
              runs.map((r) => `${r.run_id} (${r.agent_name ?? 'unknown agent'}, ${r.status ?? 'unknown'})`),
            );
          }
          if (target.status === 'failed' || target.status === 'cancelled') {
            throw runFailed(run_id, target.status, target.error, 'no error text recorded');
          }
          if (target.status !== 'running') throw reviewGone(run_id);
          const out: GetFindingsOutput = {
            repo: repo.full_name,
            pr: prNumber,
            reviews: [],
            pending_run: { run_id, status: 'running' },
          };
          return ok(`Run ${run_id} is still running. Next: call devdigest_get_findings again in a few seconds.`, out);
        }

        const summaries = picked.map((r) => summarizeReview(r, { severity, limit, offset }));
        const out: GetFindingsOutput = { repo: repo.full_name, pr: prNumber, reviews: summaries };
        if (summaries.length === 0) {
          const who = agent ? ` by ${agent.name}` : '';
          return ok(`No DevDigest review${who} for ${where} yet. Next: call devdigest_run_agent_on_pr.`, out);
        }
        const lines = summaries.map((s) => `${reviewLine(s, repo.full_name, prNumber)} ${pageText(s)}`);
        return ok(lines.join('\n'), out);
      } catch (err) {
        return toToolResult(err);
      }
    },
  };
}
