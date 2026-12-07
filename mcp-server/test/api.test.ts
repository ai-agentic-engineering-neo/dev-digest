import { describe, expect, it } from 'vitest';
import { ApiError, ApiUnavailableError, DevDigestApi } from '../src/api.js';
import { toToolError } from '../src/errors.js';
import { jsonResponse, makeFetchDouble } from './fetch-double.js';

const BASE = 'http://localhost:3001';

describe('DevDigestApi', () => {
  it('parses a successful list and applies defaults from the schema', async () => {
    const d = makeFetchDouble({
      'GET /agents': [
        { id: 'a1', name: 'General Reviewer', provider: 'openai', model: 'gpt', enabled: true, extra: 1 },
      ],
    });
    const api = new DevDigestApi({ baseUrl: BASE, fetch: d.fetch });
    const agents = await api.listAgents();
    expect(agents[0]).toMatchObject({ id: 'a1', description: '', ci_fail_on: 'critical' });
  });

  it('maps an error envelope on 404 to ApiError', async () => {
    const d = makeFetchDouble({
      'GET /pulls/x/runs': jsonResponse({ error: { code: 'not_found', message: 'Pull request not found' } }, 404),
    });
    const api = new DevDigestApi({ baseUrl: BASE, fetch: d.fetch });
    const err = await api.listRuns('x').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 404, code: 'not_found', message: 'Pull request not found' });
    expect(toToolError(err).message).toBe('DevDigest API error 404 not_found: Pull request not found.');
  });

  it('turns 403 forbidden_host into the DEVDIGEST_API_URL hint', async () => {
    const d = makeFetchDouble({
      'GET /agents': jsonResponse({ error: { code: 'forbidden_host', message: 'Host not allowed' } }, 403),
    });
    const err = await new DevDigestApi({ baseUrl: BASE, fetch: d.fetch }).listAgents().catch((e: unknown) => e);
    expect(toToolError(err).message).toBe(
      'The API rejected the Host header; set DEVDIGEST_API_URL to http://localhost:3001.',
    );
  });

  it('turns a connection failure into ApiUnavailableError with the start command', async () => {
    const api = new DevDigestApi({
      baseUrl: `${BASE}/`,
      fetch: async () => {
        throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } });
      },
    });
    const err = await api.listAgents().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiUnavailableError);
    expect(toToolError(err).message).toBe(
      `DevDigest API is not reachable at ${BASE}. Start it with ./scripts/dev.sh (or cd server && pnpm dev), then retry.`,
    );
  });

  it('maps 429 to the rate-limit text', async () => {
    const d = makeFetchDouble({
      'POST /pulls/p1/review': jsonResponse({ error: { code: 'rate_limited', message: 'Too many' } }, 429),
    });
    const err = await new DevDigestApi({ baseUrl: BASE, fetch: d.fetch }).startReview('p1', 'a1').catch((e: unknown) => e);
    expect(toToolError(err).message).toBe(
      'DevDigest allows 10 review runs per minute; wait about a minute and retry.',
    );
  });

  it('reports an unexpected response shape as an ApiError', async () => {
    const d = makeFetchDouble({ 'GET /repos': { not: 'an array' } });
    const err = await new DevDigestApi({ baseUrl: BASE, fetch: d.fetch }).listRepos().catch((e: unknown) => e);
    expect(err).toMatchObject({ code: 'unexpected_response' });
  });

  it('sends agentId as JSON on startReview and returns the first run id', async () => {
    const d = makeFetchDouble({
      'POST /pulls/p1/review': { pr_id: 'p1', runs: [{ run_id: 'r1', agent_id: 'a1', agent_name: 'X' }], reviews: [] },
    });
    const id = await new DevDigestApi({ baseUrl: BASE, fetch: d.fetch }).startReview('p1', 'a1');
    expect(id).toBe('r1');
    expect(d.calls[0]?.body).toEqual({ agentId: 'a1' });
  });

  it('reads the blast radius of a PR and defaults degraded to false', async () => {
    const d = makeFetchDouble({
      'GET /pulls/p1/blast': {
        changed_symbols: [],
        downstream: [
          { symbol: 'h', callers: [{ name: 'a', file: 'src/a.ts', line: 1 }], endpoints_affected: ['GET /x'], crons_affected: [] },
        ],
        summary: 's',
      },
    });
    const blast = await new DevDigestApi({ baseUrl: BASE, fetch: d.fetch }).getBlast('p1');
    expect(blast.degraded).toBe(false);
    expect(blast.downstream[0]?.endpoints_affected).toEqual(['GET /x']);
  });

  it('passes the optional group rank of the blast radius through', async () => {
    const group = { symbol: 'h', callers: [], endpoints_affected: [], crons_affected: [] };
    const d = makeFetchDouble({
      'GET /pulls/p1/blast': {
        changed_symbols: [],
        downstream: [{ ...group, rank: 2.5 }, { ...group, symbol: 'g' }],
        summary: 's',
      },
    });
    const blast = await new DevDigestApi({ baseUrl: BASE, fetch: d.fetch }).getBlast('p1');
    expect(blast.downstream.map((g) => g.rank)).toEqual([2.5, undefined]);
  });

  it('reports an unexpected blast shape as an ApiError', async () => {
    const d = makeFetchDouble({ 'GET /pulls/p1/blast': { summary: 's' } });
    const err = await new DevDigestApi({ baseUrl: BASE, fetch: d.fetch }).getBlast('p1').catch((e: unknown) => e);
    expect(err).toMatchObject({ code: 'unexpected_response' });
  });
});
