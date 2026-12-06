import type { RunSummary } from '@devdigest/shared';
import { MAX_MISSING_POLLS, MAX_POLL_FAILURES } from '../constants';
import { badResponse, runFailed, ToolError, toToolResult } from '../errors';
import { log } from '../log';
import { resolveAgent, resolvePr, resolveRepo } from '../resolve';
import { AgentArg, PrArg, RepoArg, RunAgentOutput } from '../schemas';
import { pageText, reviewLine, summarizeReview, zeroCounts } from '../select';
import { ok } from './result';
import type { ToolDefinition, ToolDeps, ToolExtra } from './types';

const input = { repo: RepoArg, pr: PrArg, agent: AgentArg };
const FINISHED = new Set(['done', 'failed', 'cancelled']);
const FIRST_PAGE = { limit: 10, offset: 0 };

export function runAgentOnPrTool(deps: ToolDeps): ToolDefinition<typeof input> {
  const { api, config } = deps;
  return {
    name: 'devdigest_run_agent_on_pr',
    config: {
      title: 'Run a DevDigest review on a PR',
      description:
        'Runs a new DevDigest review of one PR with one reviewer agent and waits for the result (verdict and findings). Takes up to a few minutes and calls an LLM. To read an existing review use devdigest_get_findings instead.',
      inputSchema: input,
      outputSchema: RunAgentOutput,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    handler: async ({ repo: repoArg, pr: prNumber, agent: agentArg }, extra) => {
      // The run timeout covers the whole call, so the client's own timeout is not passed first.
      const start = deps.now();
      try {
        const repo = await resolveRepo(api, repoArg);
        const pr = await resolvePr(api, repo, prNumber);
        const agent = await resolveAgent(api, agentArg, { requireEnabled: true });

        const started = await api.startReview(pr.id, agent.id);
        const runId = (started.runs.find((r) => r.agent_id === agent.id) ?? started.runs[0])?.run_id;
        if (!runId) throw badResponse('POST /pulls/:id/review');

        const final = await waitForRun(deps, pr.id, runId, extra, start);
        if (!final) {
          const seconds = Math.round(config.runTimeoutMs / 1000);
          const out: RunAgentOutput = {
            run_id: runId,
            repo: repo.full_name,
            pr: prNumber,
            agent: agent.name,
            status: 'running',
            verdict: null,
            score: null,
            counts: zeroCounts(),
            findings: [],
            total: 0,
            next_offset: null,
          };
          return ok(
            `Review ${runId} is still running after ${seconds} s. Next: call devdigest_get_findings with repo, pr and run_id ${runId} in a minute.`,
            out,
          );
        }
        if (final.status !== 'done') {
          throw runFailed(runId, final.status ?? 'failed', final.error, 'no error text recorded (the API may have restarted)');
        }

        const review = (await api.listReviews(pr.id)).find((r) => r.run_id === runId);
        if (!review) throw badResponse('GET /pulls/:id/reviews');
        const s = summarizeReview(review, FIRST_PAGE);
        const out: RunAgentOutput = {
          run_id: runId,
          repo: repo.full_name,
          pr: prNumber,
          agent: agent.name,
          status: 'done',
          verdict: s.verdict,
          score: s.score,
          counts: s.counts,
          findings: s.findings,
          total: s.total,
          next_offset: s.next_offset,
        };
        const more = s.next_offset === null ? '' : ` Pass run_id ${runId} to devdigest_get_findings for the rest.`;
        return ok(`${reviewLine({ ...s, agent: agent.name }, repo.full_name, prNumber)} ${pageText(s)}${more}`, out);
      } catch (err) {
        return toToolResult(err);
      }
    },
  };
}

/**
 * Polls the PR's runs until `runId` finishes or the timeout passes.
 * Returns the finished run, or null on timeout. Never cancels the run.
 */
async function waitForRun(
  { api, config, sleep, now }: ToolDeps,
  prId: string,
  runId: string,
  extra: ToolExtra,
  start: number,
): Promise<RunSummary | null> {
  let failures = 0;
  let missing = 0;
  const progressToken = extra._meta?.progressToken;
  const cancelled = () =>
    new ToolError(
      'Waiting was cancelled; the review keeps running in DevDigest.',
      `Call devdigest_get_findings with run_id ${runId}.`,
    );

  for (;;) {
    if (extra.signal.aborted) throw cancelled();
    let run: RunSummary | undefined;
    try {
      run = (await api.listRuns(prId)).find((r) => r.run_id === runId);
      failures = 0;
      missing = run ? 0 : missing + 1;
    } catch (err) {
      failures += 1;
      log('warn', `poll ${failures} for run ${runId} failed`, err instanceof Error ? err.message : String(err));
      if (failures > MAX_POLL_FAILURES) {
        const reason = err instanceof ToolError ? err.message : 'polling the DevDigest API failed.';
        throw new ToolError(
          `${reason} Review ${runId} may still be running in DevDigest.`,
          `When the API answers again, call devdigest_get_findings with run_id ${runId}.`,
        );
      }
    }
    if (missing >= MAX_MISSING_POLLS) {
      throw new ToolError(
        `Review ${runId} is no longer listed for this PR in DevDigest (it may have been deleted).`,
        'Call devdigest_run_agent_on_pr to run the review again.',
      );
    }
    if (run?.status && FINISHED.has(run.status)) return run;
    const elapsed = now() - start;
    if (elapsed >= config.runTimeoutMs) return null;
    if (progressToken !== undefined) {
      extra
        .sendNotification({
          method: 'notifications/progress',
          params: { progressToken, progress: Math.round(elapsed / 1000), message: 'DevDigest review running…' },
        })
        .catch((err: unknown) => log('warn', 'progress notification failed', String(err)));
    }
    try {
      await sleep(config.pollIntervalMs, extra.signal);
    } catch {
      throw cancelled();
    }
  }
}
