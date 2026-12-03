import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { DETAILED_FINDINGS_MAX, FINDINGS_LIMIT_DEFAULT } from '../constants.js';
import { buildRunOutcome, clip, outcomeText } from '../domain/format.js';
import { mapApiError } from './errors.js';
import { GetFindingsInput } from './schemas.js';
import type { ToolDeps } from './deps.js';

export function registerGetFindings(server: McpServer, deps: ToolDeps): void {
  const { api, apiUrl, results } = deps;
  server.registerTool(
    'get_findings',
    {
      description:
        'Get the verdict and findings of a DevDigest review run by run_id (from run_agent_on_pr). Reports status if the run is still going; filter by minimum severity, cap with limit, response_format=detailed adds rationale and suggestion.',
      inputSchema: GetFindingsInput,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args, extra) => {
      try {
        const result = await api.getRun(args.run_id, extra.signal);
        const { run } = result;
        if (run.status === 'running' || run.status === null) {
          const hint = 'call get_findings again in ~30 s';
          return results.toolText(`Run ${run.run_id} status: running; ${hint}.`);
        }
        if (run.status === 'failed') {
          return results.toolError(
            `Run ${run.run_id} failed: ${clip(run.error ?? 'unknown error', 300)}.`,
            "Check the agent's provider key/model in DevDigest Settings, then retry.",
          );
        }
        if (run.status === 'cancelled') {
          const hint = 'Cancelled in DevDigest; start a new run if needed.';
          return results.toolText(`Run ${run.run_id} status: cancelled. ${hint}`);
        }
        const detailed = args.response_format === 'detailed';
        const requested = args.limit ?? FINDINGS_LIMIT_DEFAULT;
        const limit = detailed ? Math.min(requested, DETAILED_FINDINGS_MAX) : requested;
        const outcome = buildRunOutcome(result, {
          limit,
          detailed,
          minSeverity: args.severity,
          withCounts: true,
        });
        if (detailed && requested > DETAILED_FINDINGS_MAX) {
          const note = `detailed output is capped at ${DETAILED_FINDINGS_MAX} findings`;
          outcome.hint = outcome.hint ? `${outcome.hint}; ${note}` : note;
        }
        const c = outcome.counts;
        const header = [
          `Run ${run.run_id} · ${outcome.agent ?? 'agent'} · ${outcome.status}`,
          `verdict ${outcome.verdict ?? 'n/a'}`,
          `score ${outcome.score ?? 'n/a'}`,
          c ? `CRITICAL ${c.CRITICAL} / WARNING ${c.WARNING} / SUGGESTION ${c.SUGGESTION}` : '',
          `${outcome.dismissed_hidden ?? 0} dismissed hidden`,
        ]
          .filter(Boolean)
          .join(' · ');
        return results.toolText(outcomeText(header, outcome));
      } catch (err) {
        return mapApiError(err, {
          apiUrl,
          results,
          notFound: {
            message: `Run ${args.run_id} not found in DevDigest.`,
            nextStep: 'Use the run_id returned by run_agent_on_pr.',
          },
        });
      }
    },
  );
}
