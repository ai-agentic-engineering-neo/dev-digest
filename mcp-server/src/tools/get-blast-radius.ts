import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { DevDigestApi } from '../api.js';
import { ToolError } from '../errors.js';
import { fail, prField, READ_ONLY, repoField, type ToolDeps } from './shared.js';

/**
 * The single seam for the future module: replace this body with a proxy to
 * GET /pulls/:id/blast and declare an outputSchema on the tool. No data is invented meanwhile.
 */
export async function fetchBlast(_api: DevDigestApi, prId: string): Promise<never> {
  throw new ToolError(
    `Blast radius is not implemented in devdigest-mcp yet (planned: proxy to GET /pulls/${prId}/blast). Open the PR in the DevDigest UI instead.`,
  );
}

export function registerGetBlastRadius(server: McpServer, deps: ToolDeps): void {
  server.registerTool(
    'get_blast_radius',
    {
      title: "Get a PR's blast radius from DevDigest",
      description:
        "Get the blast radius of a pull request from DevDigest's code index: changed symbols, their callers (file:line) and the HTTP endpoints and cron jobs above them. Use to judge what else a PR can break before review or merge. Not implemented yet: returns an error after validating repo and pr.",
      inputSchema: { repo: repoField, pr: prField },
      annotations: READ_ONLY,
    },
    async (args) => {
      try {
        const { prId } = await deps.resolver.pull(args.repo, args.pr);
        return await fetchBlast(deps.api, prId);
      } catch (err) {
        return fail(err);
      }
    },
  );
}
