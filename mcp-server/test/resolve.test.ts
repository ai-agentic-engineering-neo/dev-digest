import { describe, it, expect } from 'vitest';
import { createApiClient } from '../src/api-client';
import { toToolResult } from '../src/errors';
import { resolveAgent, resolvePr, resolveRepo } from '../src/resolve';
import { agent, fakeFetch, pr, repo } from './fake-api';

const text = (err: unknown) => (toToolResult(err).content[0] as { text: string }).text;
const client = (routes: Parameters<typeof fakeFetch>[0]) =>
  createApiClient({ baseUrl: 'http://127.0.0.1:3001', fetch: fakeFetch(routes).fetch, requestTimeoutMs: 1000 });

describe('resolve', () => {
  it('matches the repo full name case-insensitively', async () => {
    const api = client({ 'GET /repos': () => ({ body: [repo({ full_name: 'Acme/API' })] }) });
    expect((await resolveRepo(api, 'acme/api')).full_name).toBe('Acme/API');
  });

  it('lists the known PR numbers for an unknown PR', async () => {
    const r = repo();
    const api = client({
      'GET /repos/:id/pulls': () => ({ body: [pr({ number: 1, title: 'One' }), pr({ number: 3, title: 'Three' })] }),
    });
    const err = await resolvePr(api, r, 7).catch((e: unknown) => e);
    expect(text(err)).toContain('#1 One');
    expect(text(err)).toContain('#3 Three');
  });

  it('lists the agent names and points at devdigest_list_agents for an unknown agent', async () => {
    const api = client({
      'GET /agents': () => ({ body: [agent({ name: 'General Reviewer' }), agent({ name: 'Security Reviewer' })] }),
    });
    const err = await resolveAgent(api, 'Perf', { requireEnabled: true }).catch((e: unknown) => e);
    expect(text(err)).toContain('General Reviewer, Security Reviewer');
    expect(text(err)).toContain('devdigest_list_agents');
  });
});
