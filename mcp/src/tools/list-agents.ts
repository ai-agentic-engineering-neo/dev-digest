import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { AGENT_DESC_MAX } from '../constants.js';
import { clip, firstSentence } from '../domain/format.js';
import { mapApiError } from './errors.js';
import type { ToolDeps } from './deps.js';

export function registerListAgents(server: McpServer, deps: ToolDeps): void {
  const { api, apiUrl, results } = deps;
  server.registerTool(
    'list_agents',
    {
      description:
        'List the reviewer agents configured in DevDigest (id, name, provider/model, enabled). Call it first to get a valid `agent` for run_agent_on_pr.',
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (extra) => {
      try {
        const list = await api.listAgents(extra.signal);
        if (list.length === 0) {
          return results.toolText('No agents configured; create one in the DevDigest UI (Agents).');
        }
        const agents = list.map((a) => ({
          id: a.id,
          name: a.name,
          enabled: a.enabled,
          model: `${a.provider}/${a.model}`,
          description: clip(firstSentence(a.description), AGENT_DESC_MAX),
        }));
        const lines = agents.map(
          (a) => `- ${a.name} (id ${a.id}, ${a.model}, ${a.enabled ? 'enabled' : 'disabled'}) — ${a.description}`,
        );
        return results.toolText(lines.join('\n'));
      } catch (err) {
        return mapApiError(err, { apiUrl, results });
      }
    },
  );
}
