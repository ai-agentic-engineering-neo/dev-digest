import { describe, it, expect } from 'vitest';
import { createApiClient } from '../src/api-client';
import { ToolError, toToolResult } from '../src/errors';
import { agent, blast, fakeFetch } from './fake-api';

const baseUrl = 'http://127.0.0.1:3001';
const text = (err: unknown) => (toToolResult(err).content[0] as { text: string }).text;

describe('api client', () => {
  it('parses GET /agents with the shared contract', async () => {
    const { fetch } = fakeFetch({ 'GET /agents': () => ({ body: [agent({ name: 'Security Reviewer' })] }) });
    const api = createApiClient({ baseUrl, fetch, requestTimeoutMs: 1000 });
    const agents = await api.listAgents();
    expect(agents.map((a) => a.name)).toEqual(['Security Reviewer']);
  });

  it('turns a refused connection into a hint to start the API', async () => {
    const fetch = (async () => {
      throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } });
    }) as typeof globalThis.fetch;
    const api = createApiClient({ baseUrl, fetch, requestTimeoutMs: 1000 });
    const err = await api.listAgents().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ToolError);
    expect(text(err)).toContain('./scripts/dev.sh');
  });

  it('reports the code and message of an API error body', async () => {
    const { fetch } = fakeFetch({
      'GET /repos': () => ({ status: 404, body: { error: { code: 'not_found', message: 'no such thing' } } }),
    });
    const api = createApiClient({ baseUrl, fetch, requestTimeoutMs: 1000 });
    const err = await api.listRepos().catch((e: unknown) => e);
    expect(text(err)).toContain('not_found');
    expect(text(err)).toContain('no such thing');
  });

  it('tells the model to wait on a 429', async () => {
    const { fetch } = fakeFetch({ 'GET /agents': () => ({ status: 429, body: { error: { code: 'rate_limited', message: 'slow down' } } }) });
    const api = createApiClient({ baseUrl, fetch, requestTimeoutMs: 1000 });
    const err = await api.listAgents().catch((e: unknown) => e);
    expect(text(err)).toContain('Next: Wait a minute and retry.');
  });

  it('parses GET /pulls/:id/blast and rejects a body that is not a BlastRadius', async () => {
    const good = fakeFetch({ 'GET /pulls/:id/blast': () => ({ body: blast() }) });
    const ok = createApiClient({ baseUrl, fetch: good.fetch, requestTimeoutMs: 1000 });
    expect((await ok.getBlastRadius('p1')).downstream).toHaveLength(1);
    const bad = fakeFetch({ 'GET /pulls/:id/blast': () => ({ body: { nope: true } }) });
    const api = createApiClient({ baseUrl, fetch: bad.fetch, requestTimeoutMs: 1000 });
    const err = await api.getBlastRadius('p1').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ToolError);
  });
});
