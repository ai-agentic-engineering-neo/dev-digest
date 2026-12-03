import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { DevDigestApi } from './api/client.js';
import { INSTRUCTIONS, SERVER_NAME, SERVER_VERSION } from './constants.js';
import type { ToolDeps } from './tools/deps.js';
import { registerGetBlastRadius } from './tools/get-blast-radius.js';
import { registerGetConventions } from './tools/get-conventions.js';
import { registerGetFindings } from './tools/get-findings.js';
import { registerListAgents } from './tools/list-agents.js';
import { makeResults } from './tools/result.js';
import { registerRunAgentOnPr } from './tools/run-agent-on-pr.js';

export interface ServerDeps {
  api: DevDigestApi;
  apiUrl: string;
  homeDir: string;
  now?: () => number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener('abort', done, { once: true });
  });
}

/** Composition root of the MCP server: builds the tool deps and registers the five tools. */
export function createServer(deps: ServerDeps): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION }, { instructions: INSTRUCTIONS });
  const toolDeps: ToolDeps = {
    api: deps.api,
    apiUrl: deps.apiUrl,
    results: makeResults({ homeDir: deps.homeDir }),
    now: deps.now ?? Date.now,
    sleep: deps.sleep ?? defaultSleep,
  };
  registerListAgents(server, toolDeps);
  registerRunAgentOnPr(server, toolDeps);
  registerGetFindings(server, toolDeps);
  registerGetConventions(server, toolDeps);
  registerGetBlastRadius(server, toolDeps);
  return server;
}
