import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { truncateText } from '../format.js';
import { ListAgentsOutput } from './output-schemas.js';
import { runTool, toolResult, type ToolDeps } from './shared.js';

export const LIST_AGENTS_DESCRIPTION =
  'List the reviewer agents configured in DevDigest (AI code review for pull requests): name, id, model and whether ' +
  'each is enabled. Call this first to get a valid `agent` for run_agent_on_pr or get_findings. Read-only, no LLM cost.';

const AGENT_DESCRIPTION_MAX = 160;

const ListAgentsInput = z.strictObject({
  include_disabled: z.boolean().default(false).describe('Also list disabled agents.'),
});

export function registerListAgents(server: McpServer, deps: ToolDeps): void {
  server.registerTool(
    'list_agents',
    {
      title: 'List DevDigest review agents',
      description: LIST_AGENTS_DESCRIPTION,
      inputSchema: ListAgentsInput,
      outputSchema: ListAgentsOutput,
      annotations: { title: 'List DevDigest review agents', readOnlyHint: true, openWorldHint: false },
    },
    (args) =>
      runTool('list_agents', async () => {
        const all = await deps.api.listAgents();
        // Display filter only: disabled agents can still be run (A7).
        const agents = (args.include_disabled ? all : all.filter((a) => a.enabled)).map((a) => ({
          id: a.id,
          name: a.name,
          description: truncateText(a.description, AGENT_DESCRIPTION_MAX),
          provider: a.provider,
          model: a.model,
          enabled: a.enabled,
        }));
        const out: ListAgentsOutput = { agents, total: agents.length };
        if (all.length === 0) {
          out.hint = 'No agents configured. Create one in the DevDigest web UI (Agents).';
        } else if (agents.length === 0) {
          out.hint = `All ${all.length} agents are disabled. Pass include_disabled=true to list them.`;
        }
        return toolResult(out);
      }),
  );
}
