import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { createApiClient } from '../src/api-client';
import type { Config } from '../src/config';
import type { ToolDeps, ToolExtra } from '../src/tools/types';
import { fakeFetch } from './fake-api';

export const testConfig: Config = {
  apiUrl: 'http://127.0.0.1:3001',
  runTimeoutMs: 120_000,
  pollIntervalMs: 2000,
  requestTimeoutMs: 1000,
};

/** Deps over a fake API; `sleep` resolves at once and advances the fake clock. */
export function fakeDeps(routes: Parameters<typeof fakeFetch>[0]) {
  const fake = fakeFetch(routes);
  let clock = 0;
  const deps: ToolDeps = {
    api: createApiClient({ baseUrl: testConfig.apiUrl, fetch: fake.fetch, requestTimeoutMs: 1000 }),
    config: testConfig,
    sleep: async (ms) => {
      clock += ms;
    },
    now: () => clock,
  };
  return { deps, calls: fake.calls, advance: (ms: number) => (clock += ms) };
}

export function fakeExtra(over: Partial<ToolExtra> = {}): ToolExtra {
  return {
    signal: new AbortController().signal,
    requestId: 1,
    sendNotification: async () => {},
    sendRequest: (async () => ({})) as unknown as ToolExtra['sendRequest'],
    ...over,
  } as ToolExtra;
}

export const textOf = (r: CallToolResult) => (r.content[0] as { text: string }).text;
