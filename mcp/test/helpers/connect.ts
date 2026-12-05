// Connects a real MCP client to createServer() over an in-memory transport pair, plus a fake clock for polling.
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import type { JSONRPCMessage } from '@modelcontextprotocol/client';
import { createServer, type CreateServerDeps } from '../../src/server.js';
import type { Clock } from '../../src/tools/shared.js';

export async function connect(deps: CreateServerDeps) {
  const server = createServer(deps);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'devdigest-mcp-test', version: '0.0.0' });
  await server.connect(serverTransport);
  await client.connect(clientTransport);

  // Every message the server sends to the client (to assert on notifications the client would not surface).
  const received: JSONRPCMessage[] = [];
  const onmessage = clientTransport.onmessage;
  clientTransport.onmessage = (message, extra) => {
    received.push(message);
    onmessage?.(message, extra);
  };

  const close = async () => {
    await client.close();
    await server.close();
  };
  return { client, server, received, close };
}

/**
 * A clock that never really waits. `auto` mode: each sleep advances time and resolves on the next macrotask.
 * `manual` mode: each sleep stays pending until `release()` (or rejects when its signal aborts), so a test can act
 * while the tool is waiting between polls.
 */
export function fakeClock(mode: 'auto' | 'manual' = 'auto') {
  let now = 1_000_000;
  const sleeps: number[] = [];
  let aborted = 0;
  let pending: (() => void) | undefined;

  const clock: Clock = {
    now: () => now,
    sleep(ms, signal) {
      sleeps.push(ms);
      return new Promise<void>((resolve, reject) => {
        if (signal?.aborted) {
          aborted += 1;
          reject(signal.reason);
          return;
        }
        const done = () => {
          signal?.removeEventListener('abort', onAbort);
          pending = undefined;
          now += ms;
          resolve();
        };
        const onAbort = () => {
          aborted += 1;
          pending = undefined;
          reject(signal?.reason);
        };
        signal?.addEventListener('abort', onAbort, { once: true });
        if (mode === 'auto') setImmediate(done);
        else pending = done;
      });
    },
  };

  return {
    clock,
    /** Every requested sleep, in ms. */
    sleeps,
    /** How many sleeps were cut short by an abort. */
    get aborted() {
      return aborted;
    },
    /** True while a manual-mode sleep is pending. */
    get sleeping() {
      return pending !== undefined;
    },
    release() {
      pending?.();
    },
  };
}
