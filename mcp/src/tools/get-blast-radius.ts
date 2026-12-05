import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { ToolError, toToolResult } from '../errors.js';
import { prInput, repoInput } from './shared.js';

export const GET_BLAST_RADIUS_DESCRIPTION =
  "Not implemented yet. Will show which code a pull request's changes can affect (DevDigest repo-intel blast radius). " +
  'Returns an error today; use get_findings for review results or get_conventions for repo rules.';

const GetBlastRadiusInput = z.strictObject({
  repo: repoInput("Repository as 'owner/name'."),
  pr: prInput('Pull request number.'),
});

/**
 * Stub (D8): no outputSchema, no API call, always an error. Homework entry point:
 * `RepoIntelService.getBlastRadius` (server/src/modules/repo-intel/service.ts).
 */
export function registerGetBlastRadius(server: McpServer): void {
  server.registerTool(
    'get_blast_radius',
    {
      title: 'DevDigest blast radius (not implemented)',
      description: GET_BLAST_RADIUS_DESCRIPTION,
      inputSchema: GetBlastRadiusInput,
      annotations: { title: 'DevDigest blast radius (not implemented)', readOnlyHint: true, openWorldHint: false },
    },
    () =>
      toToolResult(
        new ToolError(
          'get_blast_radius is not implemented yet (planned M4 homework: expose RepoIntelService.getBlastRadius over HTTP).',
          'Use get_findings for review results or get_conventions for repo rules.',
        ),
      ),
  );
}
