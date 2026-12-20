import { describe, it, expect, afterAll } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';

/** Validation runs before any handler, so these need no database. */
const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
const PR = '11111111-1111-4111-8111-111111111111';
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('multi-agent routes (no DB)', async () => {
  const app = await buildApp({ config });
  afterAll(() => app.close());

  const launch = (payload?: object) =>
    app.inject({ method: 'POST', url: `/pulls/${PR}/multi-agent-runs`, ...(payload ? { payload } : {}) });

  it.each([
    ['an empty list', { agent_ids: [] }],
    ['9 distinct ids', { agent_ids: Array.from({ length: 9 }, (_, i) => uuid(i + 1)) }],
    ['33 entries', { agent_ids: Array.from({ length: 33 }, () => uuid(1)) }],
    ['a non-uuid entry', { agent_ids: ['abc'] }],
    ['no body', undefined],
  ] as [string, object | undefined][])('launch with %s → 422 validation_error', async (_name, payload) => {
    const res = await launch(payload);
    expect(res.statusCode).toBe(422);
    expect(res.json().error?.code ?? res.json().code).toBe('validation_error');
  });

  it('estimates without pr_id → 422 (the static route is matched, not /agents/:id)', async () => {
    const res = await app.inject({ method: 'GET', url: `/agents/estimates?agent_ids=${uuid(1)}` });
    expect(res.statusCode).toBe(422);
  });

  it('estimates with 51 ids → 422', async () => {
    const ids = Array.from({ length: 51 }, (_, i) => uuid(i + 1)).join(',');
    const res = await app.inject({ method: 'GET', url: `/agents/estimates?pr_id=${PR}&agent_ids=${ids}` });
    expect(res.statusCode).toBe(422);
  });
});
