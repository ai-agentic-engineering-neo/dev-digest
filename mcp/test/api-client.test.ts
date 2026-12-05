import { describe, expect, it } from 'vitest';
import { ApiError, ApiUnreachableError, DevDigestApi, UNEXPECTED_RESPONSE } from '../src/api/client.js';
import { fakeFetch, fixture, json, type Handler } from './helpers/fixtures.js';

const BASE = 'http://127.0.0.1:3001';
const PR = '22222222-2222-4222-8222-222222222222';
const REPO = '11111111-1111-4111-8111-111111111111';

function api(handler: Handler, opts: { baseUrl?: string; timeoutMs?: number } = {}) {
  const fake = fakeFetch(handler);
  const client = new DevDigestApi({ baseUrl: opts.baseUrl ?? BASE, fetch: fake.fetch, timeoutMs: opts.timeoutMs ?? 5_000 });
  return { client, calls: fake.calls };
}

describe('DevDigestApi happy paths', () => {
  it('listRepos parses and strips unknown fields', async () => {
    const { client, calls } = api(() => json(fixture('repos')));
    expect(await client.listRepos()).toEqual([{ id: REPO, full_name: 'acme/web' }]);
    expect(calls[0]?.url).toBe(`${BASE}/repos`);
    expect(calls[0]?.init.method).toBe('GET');
  });

  it('pullByNumber calls the by-number endpoint', async () => {
    const { client, calls } = api(() => json(fixture('pull-ref')));
    expect(await client.pullByNumber(REPO, 42)).toEqual({ id: PR, repo_id: REPO, number: 42, title: 'Add rate limiting to login' });
    expect(calls[0]?.url).toBe(`${BASE}/repos/${REPO}/pulls/by-number/42`);
  });

  it('listAgents never returns system_prompt', async () => {
    const { client } = api(() => json(fixture('agents')));
    const agents = await client.listAgents();
    expect(agents).toHaveLength(2);
    expect(agents[0]).toEqual({
      id: '33333333-3333-4333-8333-333333333333',
      name: 'Security Reviewer',
      description: 'Finds injection, auth and secret-handling bugs.',
      provider: 'openai',
      model: 'gpt-4.1',
      enabled: true,
    });
    expect(JSON.stringify(agents)).not.toContain('system_prompt');
  });

  it('startReview POSTs {agentId} as JSON and returns runs with attached', async () => {
    const { client, calls } = api(() => json(fixture('review-run')));
    const res = await client.startReview(PR, '33333333-3333-4333-8333-333333333333');
    expect(res.runs[0]).toMatchObject({ run_id: '55555555-5555-4555-8555-555555555555', attached: false });
    expect(calls[0]?.url).toBe(`${BASE}/pulls/${PR}/review`);
    expect(calls[0]?.init.method).toBe('POST');
    expect(calls[0]?.init.body).toBe(JSON.stringify({ agentId: '33333333-3333-4333-8333-333333333333' }));
    expect((calls[0]?.init.headers as Record<string, string>)['content-type']).toBe('application/json');
  });

  it('listRuns keeps only the used run fields', async () => {
    const { client, calls } = api(() => json(fixture('runs')));
    const runs = await client.listRuns(PR);
    expect(runs[0]).toEqual({
      run_id: '55555555-5555-4555-8555-555555555555',
      agent_id: '33333333-3333-4333-8333-333333333333',
      agent_name: 'Security Reviewer',
      status: 'done',
      error: null,
      duration_ms: 41250,
      cost_usd: 0.0512,
    });
    expect(runs[1]?.status).toBe('failed');
    expect(calls[0]?.url).toBe(`${BASE}/pulls/${PR}/runs`);
  });

  it('cancelRun POSTs without a body', async () => {
    const { client, calls } = api(() => json({ ok: true }));
    expect(await client.cancelRun('55555555-5555-4555-8555-555555555555')).toEqual({ ok: true });
    expect(calls[0]?.url).toBe(`${BASE}/runs/55555555-5555-4555-8555-555555555555/cancel`);
    expect(calls[0]?.init.method).toBe('POST');
    expect(calls[0]?.init.body).toBeUndefined();
  });

  it('listReviews passes latest=per-agent only when asked', async () => {
    const { client, calls } = api(() => json(fixture('reviews')));
    const reviews = await client.listReviews(PR, { latest: 'per-agent' });
    await client.listReviews(PR);
    expect(calls.map((c) => c.url)).toEqual([`${BASE}/pulls/${PR}/reviews?latest=per-agent`, `${BASE}/pulls/${PR}/reviews`]);
    expect(reviews[0]?.findings[0]).toEqual({
      id: 'f-1',
      severity: 'CRITICAL',
      category: 'security',
      title: 'SQL injection in login',
      file: 'src/auth/login.ts',
      start_line: 18,
      end_line: 22,
      rationale: 'The username is concatenated into the query string.',
      suggestion: 'Use a parameterized query.',
      dismissed_at: null,
    });
    expect(reviews[0]?.findings[1]?.dismissed_at).toBe('2026-12-05T10:00:00.000Z');
  });

  it('listConventions parses items and scanned_at', async () => {
    const { client, calls } = api(() => json(fixture('conventions')));
    const list = await client.listConventions(REPO);
    expect(list.scanned_at).toBe('2026-12-01T10:00:00.000Z');
    expect(list.items).toHaveLength(2);
    expect(list.items[0]).not.toHaveProperty('id');
    expect(calls[0]?.url).toBe(`${BASE}/repos/${REPO}/conventions`);
  });
});

describe('DevDigestApi requests', () => {
  it('never sends an Origin header', async () => {
    const { client, calls } = api(() => json(fixture('review-run')));
    await client.startReview(PR, 'a');
    const headers = new Headers(calls[0]?.init.headers);
    expect(headers.has('origin')).toBe(false);
    expect(headers.get('accept')).toBe('application/json');
  });

  it('joins the base URL without doubling slashes', async () => {
    const { client, calls } = api(() => json([]), { baseUrl: 'http://localhost:4000/' });
    await client.listRepos();
    expect(calls[0]?.url).toBe('http://localhost:4000/repos');
  });

  it('encodes path segments', async () => {
    const { client, calls } = api(() => json({ items: [], scanned_at: null }));
    await client.listConventions('a/../b');
    expect(calls[0]?.url).toBe(`${BASE}/repos/a%2F..%2Fb/conventions`);
  });
});

describe('DevDigestApi errors', () => {
  it('maps a rejected fetch (connection refused) to ApiUnreachableError', async () => {
    const { client } = api(() => {
      throw new TypeError('fetch failed', { cause: Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }) });
    });
    const err = await client.listRepos().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiUnreachableError);
    expect(err).toMatchObject({ baseUrl: BASE, reason: 'network' });
  });

  it('parses a 404 ApiErrorBody into ApiError', async () => {
    const { client } = api(() => json(fixture('error-404'), 404));
    const err = await client.pullByNumber(REPO, 42).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 404, code: 'NOT_FOUND', message: 'Pull request not found' });
  });

  it('keeps the 429 status', async () => {
    const { client } = api(() => json({ error: { code: 'RATE_LIMITED', message: 'Rate limit exceeded, retry in 1 minute' } }, 429));
    await expect(client.startReview(PR, 'a')).rejects.toMatchObject({ status: 429, code: 'RATE_LIMITED' });
  });

  it('falls back when a 500 body is not JSON', async () => {
    const { client } = api(() => new Response('<html>Internal Server Error</html>', { status: 500, statusText: 'Internal Server Error' }));
    const err = await client.listRuns(PR).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 500, code: 'HTTP_500', message: 'Internal Server Error' });
    expect((err as Error).message).not.toContain('<html>');
  });

  it('rejects malformed 2xx JSON without dumping the body', async () => {
    const { client } = api(() => new Response('{"items": [', { status: 200 }));
    const err = await client.listConventions(REPO).catch((e: unknown) => e);
    expect(err).toMatchObject({ status: 200, code: UNEXPECTED_RESPONSE, message: 'unexpected API response' });
  });

  it('rejects a 2xx body that does not match the schema', async () => {
    const { client } = api(() => json([{ id: 1, full_name: null, secret: 'do-not-leak' }]));
    const err = await client.listRepos().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ code: UNEXPECTED_RESPONSE, message: 'unexpected API response' });
    expect((err as Error).message).not.toContain('do-not-leak');
  });

  it('aborts after timeoutMs and reports ApiUnreachableError(timeout)', async () => {
    let seen: AbortSignal | undefined;
    const { client } = api(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          seen = init.signal ?? undefined;
          init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
        }),
      { timeoutMs: 20 },
    );
    const err = await client.listRepos().catch((e: unknown) => e);
    expect(seen?.aborted).toBe(true);
    expect(err).toBeInstanceOf(ApiUnreachableError);
    expect(err).toMatchObject({ reason: 'timeout' });
  });

  it('passes a caller abort through instead of reporting the API as unreachable', async () => {
    const { client } = api(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
        }),
    );
    const controller = new AbortController();
    const pending = client.listRuns(PR, { signal: controller.signal }).catch((e: unknown) => e);
    controller.abort(new Error('client cancelled'));
    const err = await pending;
    expect(err).not.toBeInstanceOf(ApiUnreachableError);
    expect((err as Error).message).toBe('client cancelled');
  });
});
