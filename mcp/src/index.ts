import { homedir } from 'node:os';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { DevDigestApi } from './api/client.js';
import { loadConfig } from './config.js';
import { log } from './log.js';
import { createServer } from './server.js';

async function main(): Promise<void> {
  let apiUrl: string;
  try {
    apiUrl = loadConfig().apiUrl;
  } catch (err) {
    log('error', (err as Error).message);
    process.exit(1);
  }
  const server = createServer({ api: new DevDigestApi({ baseUrl: apiUrl }), apiUrl, homeDir: homedir() });
  // The client closing stdin ends the session (also lets a piped smoke test exit).
  process.stdin.on('end', () => process.exit(0));
  process.stdin.on('close', () => process.exit(0));
  await server.connect(new StdioServerTransport());
  log('info', 'devdigest-mcp ready', { apiUrl });
}

main().catch((err: unknown) => {
  log('error', 'fatal', { error: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});
