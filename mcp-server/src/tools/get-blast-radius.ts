import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { ApiError, type DevDigestApi } from '../api.js';
import type { ApiBlast } from '../api-schemas.js';
import { BLAST_SYMBOLS_MAX } from '../config.js';
import { ToolError } from '../errors.js';
import { fail, ok, prField, READ_ONLY, repoField, type ToolDeps } from './shared.js';

/**
 * The seam to the server: the route reads the PR's stored files, and opening the PR is what
 * fills them, so the PR is opened first (best effort: a failure here shows up as an empty answer).
 */
export async function fetchBlast(api: DevDigestApi, prId: string): Promise<ApiBlast> {
  try {
    await api.getPull(prId);
  } catch {
    // The blast read below reports what matters.
  }
  return api.getBlast(prId);
}

export function registerGetBlastRadius(server: McpServer, deps: ToolDeps): void {
  server.registerTool(
    'get_blast_radius',
    {
      title: "Get a PR's blast radius from DevDigest",
      description:
        "Get the blast radius of a pull request from DevDigest's prebuilt code index: changed symbols, their callers (file:line) and the HTTP endpoints and cron jobs that depend on them. Use to judge what else a PR can break before review or merge. Reads the index only (no LLM); returns { summary, downstream[], degraded, reason }.",
      inputSchema: { repo: repoField, pr: prField },
      outputSchema: {
        repo: z.string(),
        pr: z.number(),
        summary: z.string(),
        degraded: z.boolean().describe('True when the index is incomplete: callers may be missing'),
        reason: z.string().nullable().describe('Why it is incomplete, e.g. index_partial'),
        indexed_sha: z.string().nullable(),
        changed_symbols: z.array(z.object({ name: z.string(), file: z.string(), kind: z.string() })),
        downstream: z.array(
          z.object({
            symbol: z.string(),
            callers: z.array(z.object({ name: z.string(), file: z.string(), line: z.number() })),
            endpoints_affected: z.array(z.string()),
            crons_affected: z.array(z.string()),
            rank: z.number().optional().describe('Highest caller rank; downstream is sorted by it'),
          }),
        ),
        truncated: z.boolean(),
        next_step: z.string().nullable(),
      },
      annotations: READ_ONLY,
    },
    async (args) => {
      try {
        const { repo, prId, number } = await deps.resolver.pull(args.repo, args.pr);
        let blast: ApiBlast;
        try {
          blast = await fetchBlast(deps.api, prId);
        } catch (err) {
          if (err instanceof ApiError && err.status === 404) {
            throw new ToolError(
              `PR #${number} is no longer in DevDigest for ${repo.full_name}. Check the number with gh pr list or the GitHub MCP and call again.`,
            );
          }
          throw err;
        }

        const reason = blast.reason ?? null;
        return ok({
          repo: repo.full_name,
          pr: number,
          summary: blast.summary,
          degraded: blast.degraded,
          reason,
          indexed_sha: blast.indexed_sha ?? null,
          changed_symbols: blast.changed_symbols.slice(0, BLAST_SYMBOLS_MAX),
          downstream: blast.downstream,
          truncated: blast.changed_symbols.length > BLAST_SYMBOLS_MAX,
          next_step: blast.degraded
            ? `The code index is ${reason ?? 'incomplete'}: callers may be missing. Re-index the repo in DevDigest, then call again.`
            : null,
        });
      } catch (err) {
        return fail(err);
      }
    },
  );
}
