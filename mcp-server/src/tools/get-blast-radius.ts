import { toToolResult } from '../errors';
import { resolvePr, resolveRepo } from '../resolve';
import { BlastRadiusOutput, PrArg, RepoArg } from '../schemas';
import { ok } from './result';
import type { ToolDefinition, ToolDeps } from './types';

const input = { repo: RepoArg, pr: PrArg };

const RESYNC_HINT =
  'Next: Resync the repo on its Project context page in DevDigest, then call again.';

/** Built from the repo name, PR number, counts and the reason enum only: never from repo text. */
function summaryOf(out: BlastRadiusOutput): string {
  let text = `Blast radius of ${out.repo}#${out.pr}: ${out.summary}.`;
  if (out.degraded) text += ` Index is degraded (${out.reason ?? 'no_data'}). ${RESYNC_HINT}`;
  else if (!out.downstream.some((d) => d.callers.length > 0)) text += ' No downstream callers found.';
  return text;
}

export function getBlastRadiusTool({ api }: ToolDeps): ToolDefinition<typeof input> {
  return {
    name: 'devdigest_get_blast_radius',
    config: {
      title: "Get a PR's blast radius",
      description:
        'Call before approving or reviewing a PR to see which callers, HTTP endpoints and crons its changed symbols reach; read-only, from the repo index.',
      inputSchema: input,
      outputSchema: BlastRadiusOutput,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    handler: async ({ repo: repoArg, pr }) => {
      try {
        const repo = await resolveRepo(api, repoArg);
        const stored = await resolvePr(api, repo, pr);
        const blast = await api.getBlastRadius(stored.id);
        const out: BlastRadiusOutput = { repo: repo.full_name, pr, ...blast };
        return ok(summaryOf(out), out);
      } catch (err) {
        return toToolResult(err);
      }
    },
  };
}
