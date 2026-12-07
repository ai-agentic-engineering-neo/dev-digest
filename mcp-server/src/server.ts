import { readFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { DevDigestApi } from './api.js';
import { POLL_INTERVAL_MS } from './config.js';
import { Resolver } from './resolve.js';
import { registerGetBlastRadius } from './tools/get-blast-radius.js';
import { registerGetConventions } from './tools/get-conventions.js';
import { registerGetFindings } from './tools/get-findings.js';
import { registerListAgents } from './tools/list-agents.js';
import { registerRunAgentOnPr } from './tools/run-agent-on-pr.js';
import type { ToolDeps } from './tools/shared.js';

export const SERVER_NAME = 'devdigest-mcp';

export const INSTRUCTIONS =
  "DevDigest tools run the user's own DevDigest AI reviewer agents on GitHub pull requests already imported into the local DevDigest studio, and read their findings, a repo's accepted house conventions and a PR's blast radius. Use them when the user asks to review a PR with a DevDigest agent or asks about DevDigest findings or conventions; list PRs and repos with gh or the GitHub MCP instead.";

function packageVersion(): string {
  try {
    const raw = readFileSync(new URL('../package.json', import.meta.url), 'utf8');
    return (JSON.parse(raw) as { version?: string }).version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

export interface ServerOptions {
  api: DevDigestApi;
  wait?: ToolDeps['wait'];
}

export function createServer(opts: ServerOptions): McpServer {
  const server = new McpServer(
    { name: SERVER_NAME, version: packageVersion() },
    { instructions: INSTRUCTIONS },
  );
  const deps: ToolDeps = {
    api: opts.api,
    resolver: new Resolver(opts.api),
    wait: opts.wait ?? { intervalMs: POLL_INTERVAL_MS },
  };
  registerListAgents(server, deps);
  registerRunAgentOnPr(server, deps);
  registerGetFindings(server, deps);
  registerGetConventions(server, deps);
  registerGetBlastRadius(server, deps);
  return server;
}
