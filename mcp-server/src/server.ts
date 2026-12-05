import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ZodRawShape } from 'zod';
import { SERVER_INSTRUCTIONS, SERVER_NAME, SERVER_VERSION } from './constants';
import { getBlastRadiusTool } from './tools/get-blast-radius';
import { getConventionsTool } from './tools/get-conventions';
import { getFindingsTool } from './tools/get-findings';
import { listAgentsTool } from './tools/list-agents';
import { runAgentOnPrTool } from './tools/run-agent-on-pr';
import type { ToolDefinition, ToolDeps } from './tools/types';

/** The devdigest MCP server with its five tools. No transport here: the caller connects one. */
export function createServer(deps: ToolDeps): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION }, { instructions: SERVER_INSTRUCTIONS });
  register(server, listAgentsTool(deps));
  register(server, runAgentOnPrTool(deps));
  register(server, getFindingsTool(deps));
  register(server, getConventionsTool(deps));
  register(server, getBlastRadiusTool(deps));
  return server;
}

// registerTool's generic inference over our shapes hits TS2589 (instantiation
// too deep); the handler types are already checked in ToolDefinition, so call
// it through a plain signature.
type LooseRegister = (name: string, config: ToolDefinition<ZodRawShape>['config'], cb: unknown) => unknown;

function register<In extends ZodRawShape>(server: McpServer, def: ToolDefinition<In>): void {
  (server.registerTool.bind(server) as LooseRegister)(def.name, def.config, def.handler);
}
