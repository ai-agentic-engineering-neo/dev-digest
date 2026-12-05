import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { DATA_NOTICE, enforceBudget, projectConventions } from '../format.js';
import { mapApiError } from '../resolve.js';
import { GetConventionsOutput, ResponseFormat } from './output-schemas.js';
import { repoInput, runTool, toolResult, type ToolDeps } from './shared.js';

export const GET_CONVENTIONS_DESCRIPTION =
  'Get the coding conventions DevDigest extracted from a repository (accepted rules by default): rule, category, ' +
  "confidence and the evidence file. Use them as the repo's review or coding rules. Read-only, no LLM cost.";

const GetConventionsInput = z.strictObject({
  repo: repoInput("Repository as 'owner/name'."),
  status: z
    .enum(['accepted', 'pending', 'rejected', 'all'])
    .default('accepted')
    .describe('Which conventions to return.'),
  limit: z.number().int().min(1).max(100).default(30).describe('Max conventions.'),
  response_format: ResponseFormat.default('concise').describe("'detailed' adds the code snippet and GitHub link."),
});

export function registerGetConventions(server: McpServer, deps: ToolDeps): void {
  server.registerTool(
    'get_conventions',
    {
      title: 'Get DevDigest repo conventions',
      description: GET_CONVENTIONS_DESCRIPTION,
      inputSchema: GetConventionsInput,
      outputSchema: GetConventionsOutput,
      annotations: { title: 'Get DevDigest repo conventions', readOnlyHint: true, openWorldHint: false },
    },
    (args) =>
      runTool('get_conventions', async () => {
        const repo = await deps.resolver.resolveRepo(args.repo);
        const list = await deps.api.listConventions(repo.id).catch((err: unknown) => {
          throw mapApiError(err);
        });
        const projected = projectConventions(list, {
          status: args.status,
          limit: args.limit,
          responseFormat: args.response_format,
        });

        const out: GetConventionsOutput = {
          repo: repo.full_name,
          status: args.status,
          scanned_at: projected.scanned_at,
          total: projected.total,
          conventions: projected.conventions,
          data_notice: DATA_NOTICE,
        };
        if (projected.conventions.length < projected.total) {
          out.truncated = {
            shown: projected.conventions.length,
            total: projected.total,
            hint: 'Pass a higher limit (max 100) to see more.',
          };
        }
        if (projected.scanned_at === null) {
          out.hint = `No conventions extracted yet for ${repo.full_name}. Run Extract on the repo's Conventions page in the DevDigest web UI.`;
        } else if (projected.total === 0 && args.status !== 'all') {
          out.hint = `No ${args.status} conventions for ${repo.full_name}. Pass status='all' to see every extracted convention.`;
        }
        return toolResult(enforceBudget(out));
      }),
  );
}
