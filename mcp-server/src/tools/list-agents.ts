import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { DESCRIPTION_MAX } from '../config.js';
import { truncateText } from '../compact.js';
import { fail, ok, READ_ONLY, type ToolDeps } from './shared.js';

export function registerListAgents(server: McpServer, deps: ToolDeps): void {
  server.registerTool(
    'list_agents',
    {
      title: 'List DevDigest reviewer agents',
      description:
        'List the AI reviewer agents configured in DevDigest: name, id, model, whether enabled, and the severity that makes a finding blocking. Call this first when the user names a DevDigest agent or reviewer, to get a valid `agent` for run_agent_on_pr or get_findings. Returns { agents[] }.',
      inputSchema: {},
      outputSchema: {
        agents: z.array(
          z.object({
            id: z.string(),
            name: z.string(),
            description: z.string(),
            provider: z.string(),
            model: z.string(),
            enabled: z.boolean(),
            blocking_severity: z.enum(['never', 'critical', 'warning', 'any']),
          }),
        ),
        next_step: z.string().nullable(),
      },
      annotations: READ_ONLY,
    },
    async () => {
      try {
        const agents = await deps.api.listAgents();
        return ok({
          agents: agents.map((a) => ({
            id: a.id,
            name: a.name,
            description: truncateText(a.description, DESCRIPTION_MAX),
            provider: a.provider,
            model: a.model,
            enabled: a.enabled,
            blocking_severity: a.ci_fail_on,
          })),
          next_step:
            agents.length === 0
              ? 'No agents yet: create an agent in DevDigest → Agents, or run `pnpm db:seed` in server/.'
              : null,
        });
      } catch (err) {
        return fail(err);
      }
    },
  );
}
