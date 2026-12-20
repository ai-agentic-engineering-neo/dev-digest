import { MAX_TEXT_CHARS } from '../constants';
import { cap, toToolResult } from '../errors';
import { ListAgentsOutput } from '../schemas';
import { ok } from './result';
import type { ToolDefinition, ToolDeps } from './types';

export function listAgentsTool({ api }: ToolDeps): ToolDefinition<Record<string, never>> {
  return {
    name: 'devdigest_list_agents',
    config: {
      title: 'List DevDigest reviewer agents',
      description:
        'Call first when the user names a DevDigest reviewer agent, to get its exact name or id for devdigest_run_agent_on_pr / devdigest_get_findings. Lists every configured agent with whether it is enabled.',
      inputSchema: {},
      outputSchema: ListAgentsOutput,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    handler: async () => {
      try {
        const agents = (await api.listAgents()).map((a) => ({
          id: a.id,
          name: a.name,
          description: cap(a.description, MAX_TEXT_CHARS),
          enabled: a.enabled,
          model: a.model,
        }));
        const enabled = agents.filter((a) => a.enabled).length;
        const out: ListAgentsOutput = { agents };
        return ok(`${agents.length} DevDigest agents, ${enabled} enabled.`, out);
      } catch (err) {
        return toToolResult(err);
      }
    },
  };
}
