#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { DevDigestApi } from './api.js';
import { loadConfig } from './config.js';
import { createServer } from './server.js';

// stdout carries JSON-RPC only: every log goes to stderr.
async function main(): Promise<void> {
  const config = loadConfig();
  const server = createServer({ api: new DevDigestApi({ baseUrl: config.apiUrl }) });
  await server.connect(new StdioServerTransport());
  console.error(`devdigest-mcp ready (API ${config.apiUrl})`);
}

main().catch((err: unknown) => {
  console.error(`devdigest-mcp failed to start: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
