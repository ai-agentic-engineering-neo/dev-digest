import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createApiClient } from './api-client';
import { installCrashHandlers } from './crash';
import { loadConfig, type Config } from './config';
import { log } from './log';
import { createServer } from './server';

/** Waits `ms`; rejects at once when `signal` aborts. */
function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

installCrashHandlers(process, { exit: (code) => process.exit(code), log });

let config: Config;
try {
  config = loadConfig();
} catch (err) {
  log('error', err instanceof Error ? err.message : String(err));
  process.exit(1);
}

// No API call at start: the server starts even when the API is down.
const api = createApiClient({ baseUrl: config.apiUrl, requestTimeoutMs: config.requestTimeoutMs });
const server = createServer({ api, config, sleep, now: Date.now });
await server.connect(new StdioServerTransport());
log('info', `devdigest-mcp ready, API ${config.apiUrl}`);
