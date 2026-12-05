// stdio entry point. stdout carries MCP protocol messages only; every log line goes to stderr (src/log.ts).
// Shutdown never cancels review runs on the server (spec A8): closing the transport aborts in-flight tool calls
// with "Connection closed", and run_agent_on_pr skips the cancel call for that reason.
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { DevDigestApi } from './api/client.js';
import { loadConfig, type McpConfig } from './config.js';
import { log } from './log.js';
import { createServer, SERVER_VERSION } from './server.js';

async function main(): Promise<void> {
  let config: McpConfig;
  try {
    config = loadConfig();
  } catch (err) {
    log.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }

  const api = new DevDigestApi({ baseUrl: config.apiUrl, fetch: globalThis.fetch, timeoutMs: config.httpTimeoutMs });
  const server = createServer({ api, config });

  let shuttingDown = false;
  const shutdown = async (reason: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    log.info(`shutting down (${reason})`);
    try {
      await server.close();
    } catch (err) {
      log.warn('error while closing the MCP server', err);
    }
    // Exit explicitly: an in-flight HTTP request to the API must not keep the process alive after the client left.
    process.exit(0);
  };

  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));

  await server.connect(new StdioServerTransport());
  // The stdio transport closes itself when stdin ends (client gone) and then fires onclose.
  server.server.onclose = () => void shutdown('stdin closed');

  log.info(`devdigest-mcp ${SERVER_VERSION} ready on stdio (API ${config.apiUrl})`);
}

main().catch((err: unknown) => {
  log.error('fatal error during startup', err);
  process.exit(1);
});
