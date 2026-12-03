import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { ApiHttpError } from '../api/client.js';
import {
  POLL_INTERVAL_MS,
  RATE_LIMIT_BACKOFF_MS,
  RUN_FINDINGS_CAP,
  WAIT_TIMEOUT_MS,
} from '../constants.js';
import { buildRunOutcome, clip, outcomeText } from '../domain/format.js';
import { findPull, findRepo, matchAgent } from '../domain/resolve.js';
import { mapApiError } from './errors.js';
import { RunAgentInput } from './schemas.js';
import type { ToolDeps } from './deps.js';

export function registerRunAgentOnPr(server: McpServer, deps: ToolDeps): void {
  const { api, apiUrl, results, now, sleep } = deps;

  server.registerTool(
    'run_agent_on_pr',
    {
      description:
        'Run one DevDigest reviewer agent on a GitHub pull request and wait up to 5 minutes for its verdict and top findings. Every call starts a new paid LLM run; to re-read results use get_findings(run_id).',
      inputSchema: RunAgentInput,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async (args, extra): Promise<CallToolResult> => {
      const signal = extra.signal;
      let runId: string | undefined;
      try {
        const [agents, repos] = await Promise.all([api.listAgents(signal), api.listRepos(signal)]);

        const match = matchAgent(agents, args.agent);
        if (!match.ok) {
          if (match.reason === 'ambiguous') {
            const ids = match.candidates.map((a) => `${a.name} (id ${a.id})`).join(', ');
            return results.toolError(`Agent "${args.agent}" is ambiguous: ${ids}.`, 'Call again with the id.');
          }
          return results.toolError(`Agent "${args.agent}" not found.`, 'Call list_agents for valid names/ids.');
        }
        const agent = match.agent;

        const repo = findRepo(repos, args.repo);
        if (!repo) {
          return results.toolError(
            `Repository ${args.repo} is not connected to DevDigest.`,
            'Add it in the DevDigest UI (Repos → Add repository), wait for the clone, then retry.',
          );
        }

        const pulls = await api.listPulls(repo.id, signal);
        const pull = findPull(pulls, args.pr);
        if (!pull) {
          return results.toolError(
            `PR #${args.pr} not found in ${args.repo}.`,
            'DevDigest just synced open PRs from GitHub; check the number, or configure the GitHub token in DevDigest Settings.',
          );
        }

        const started = await api.startReview(pull.id, agent.id, signal);
        const first = started.runs[0];
        if (!first) {
          return results.toolError('DevDigest started no run.', 'Retry once; check the API logs if it persists.');
        }
        runId = first.run_id;
        const id = runId;

        const progressToken = extra._meta?.progressToken;
        const start = now();
        const stopped = (): CallToolResult =>
          results.toolText(
            `Stopped waiting for run ${id} (status: running); it keeps running in DevDigest. Call get_findings(run_id) later.`,
          );
        const timedOut = (): CallToolResult => {
          const hint = 'Still running after 5 min. Call get_findings(run_id) later.';
          return results.toolText(`Run ${id} status: running. ${hint}`);
        };

        for (;;) {
          if (signal.aborted) return stopped();
          let result;
          try {
            result = await api.getRun(id, signal);
          } catch (err) {
            if (signal.aborted) return stopped();
            if (err instanceof ApiHttpError && err.status === 429) {
              if (now() - start >= WAIT_TIMEOUT_MS) return timedOut();
              await sleep(RATE_LIMIT_BACKOFF_MS, signal);
              continue;
            }
            throw err;
          }

          const status = result.run.status;
          if (status === 'failed') {
            return results.toolError(
              `Run ${id} failed: ${clip(result.run.error ?? 'unknown error', 300)}.`,
              "Check the agent's provider key/model in DevDigest Settings, then retry.",
            );
          }
          if (status === 'cancelled') {
            const hint = 'Cancelled in DevDigest; start a new run if needed.';
            return results.toolText(`Run ${id} status: cancelled. ${hint}`);
          }
          if (status === 'done') {
            const outcome = buildRunOutcome(result, { limit: RUN_FINDINGS_CAP });
            const header =
              `PR ${args.repo}#${args.pr} · run ${id} · ${agent.name} · ${outcome.status} · verdict ${outcome.verdict ?? 'n/a'} · score ${outcome.score ?? 'n/a'}` +
              (outcome.dismissed_hidden ? ` · ${outcome.dismissed_hidden} dismissed hidden` : '') +
              (agent.enabled ? '' : ' (agent is disabled in DevDigest)');
            return results.toolText(outcomeText(header, outcome));
          }

          const elapsed = now() - start;
          if (elapsed >= WAIT_TIMEOUT_MS) return timedOut();
          if (progressToken !== undefined) {
            const elapsedSec = Math.floor(elapsed / 1000);
            await extra
              .sendNotification({
                method: 'notifications/progress',
                params: {
                  progressToken,
                  progress: elapsedSec,
                  total: WAIT_TIMEOUT_MS / 1000,
                  message: `review running (${elapsedSec}s)`,
                },
              })
              .catch(() => undefined);
          }
          await sleep(POLL_INTERVAL_MS, signal);
        }
      } catch (err) {
        if (signal.aborted) {
          return results.toolText(
            runId
              ? `Stopped waiting for run ${runId} (status: running); it keeps running in DevDigest. Call get_findings(run_id) later.`
              : 'Request cancelled before a run was started.',
          );
        }
        return mapApiError(err, { apiUrl, results });
      }
    },
  );
}
