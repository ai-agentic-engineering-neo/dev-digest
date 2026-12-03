import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { BLAST_SYMBOLS_MAX } from '../constants.js';
import { blastText } from '../domain/blast.js';
import { findPull, findRepo } from '../domain/resolve.js';
import { mapApiError } from './errors.js';
import { BlastRadiusInput } from './schemas.js';
import type { ToolDeps } from './deps.js';

export function registerGetBlastRadius(server: McpServer, deps: ToolDeps): void {
  const { api, apiUrl, results } = deps;
  server.registerTool(
    'get_blast_radius',
    {
      description:
        "Show what a pull request can affect: the symbols it changes, their callers (file:line) and the HTTP endpoints and crons behind them, read from DevDigest's repo index. Use it before reviewing or changing a PR; it never calls a model.",
      inputSchema: BlastRadiusInput,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args, extra) => {
      const signal = extra.signal;
      try {
        const repos = await api.listRepos(signal);
        const repo = findRepo(repos, args.repo);
        if (!repo) {
          return results.toolError(
            `Repository ${args.repo} is not connected to DevDigest.`,
            'Add it in the DevDigest UI (Repos → Add repository), wait for the clone and indexing, then retry.',
          );
        }
        const pulls = await api.listPulls(repo.id, signal);
        const pull = findPull(pulls, args.pr);
        if (!pull) {
          return results.toolError(
            `PR #${args.pr} not found in ${args.repo}.`,
            'DevDigest just synced PRs from GitHub; check the number, or configure the GitHub token in DevDigest Settings.',
          );
        }
        try {
          await api.refreshPull(pull.id, signal);
        } catch {
          // best-effort: the persisted files are used
        }
        const blast = await api.getBlast(pull.id, signal);
        return results.toolText(blastText(repo.full_name, args.pr, blast, BLAST_SYMBOLS_MAX));
      } catch (err) {
        return mapApiError(err, {
          apiUrl,
          results,
          notFound: { message: `PR #${args.pr} not found in ${args.repo}.`, nextStep: 'Check the PR number in DevDigest.' },
        });
      }
    },
  );
}
