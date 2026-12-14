import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';

const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
const UUID = '11111111-1111-4111-8111-111111111111';

/** Validation runs before any handler: no DB is reached in these tests (AC-62). */
describe('eval routes: validation before handler logic', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await buildApp({
      config,
      overrides: {
        auth: {
          currentUser: async () => ({ id: UUID, email: 'a@b.c', name: 'a' }),
          currentWorkspace: async () => ({ id: UUID, name: 'w' }),
        } as never,
      },
    });
  });
  afterAll(async () => {
    await app.close();
  });

  const status = async (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: unknown) =>
    (await app.inject({ method, url, ...(payload !== undefined ? { payload: payload as object } : {}) })).statusCode;

  it('rejects non-uuid path params with 422', async () => {
    // Every :id route validates the uuid at the edge.
    expect(await status('GET', '/findings/nope/eval-case/preview')).toBe(422);
    expect(await status('GET', '/eval-cases/nope')).toBe(422);
    expect(await status('DELETE', '/eval-cases/nope')).toBe(422);
    expect(await status('GET', '/eval-runs/nope')).toBe(422);
    expect(await status('POST', '/eval-runs/nope/cancel')).toBe(422);
    expect(await status('GET', '/agents/nope/eval-cases')).toBe(422);
  });

  it('rejects a bad preview scope with 422', async () => {
    // scope must be pr | file.
    expect(await status('GET', `/findings/${UUID}/eval-case/preview?scope=all`)).toBe(422);
  });

  it('rejects trials outside 1-5 with 422 (AC-36)', async () => {
    // 0 and 6 are out of range for both run-start routes.
    expect(await status('POST', `/agents/${UUID}/eval-runs`, { trials: 0 })).toBe(422);
    expect(await status('POST', `/agents/${UUID}/eval-runs`, { trials: 6 })).toBe(422);
    expect(await status('POST', '/eval-runs/run-all', { trials: 6 })).toBe(422);
  });

  it('rejects an invalid case body with 422', async () => {
    // Empty name, empty expectations and a reversed range all fail the shared contract.
    expect(await status('POST', `/agents/${UUID}/eval-cases`, { name: '', input_diff: 'x', pr_meta: { title: 't', description: null }, expectations: [] })).toBe(422);
    expect(
      await status('POST', `/agents/${UUID}/eval-cases`, {
        name: 'n',
        input_diff: 'x',
        pr_meta: { title: 't', description: null },
        expectations: [{ kind: 'must_find', file: 'a', start_line: 5, end_line: 2 }],
      }),
    ).toBe(422);
  });

  it('rejects unknown patch fields and a non-confirmed status with 422', async () => {
    // The patch is strict and may only set status to confirmed.
    expect(await status('PATCH', `/eval-cases/${UUID}`, { status: 'draft' })).toBe(422);
    expect(await status('PATCH', `/eval-cases/${UUID}`, { bogus: 1 })).toBe(422);
  });

  it('rejects a compare query without two uuids with 422', async () => {
    // Both a and b are required uuids.
    expect(await status('GET', `/eval-runs/compare?a=${UUID}`)).toBe(422);
    expect(await status('GET', '/eval-runs/compare?a=x&b=y')).toBe(422);
  });

  it('rejects a bad promote request with 422 before any handler logic', async () => {
    // Non-uuid id, missing/zero/fractional version and an unknown field all fail at the edge.
    expect(await status('POST', '/eval-runs/nope/promote', { expected_agent_version: 1 })).toBe(422);
    expect(await status('POST', `/eval-runs/${UUID}/promote`, {})).toBe(422);
    expect(await status('POST', `/eval-runs/${UUID}/promote`, { expected_agent_version: 0 })).toBe(422);
    expect(await status('POST', `/eval-runs/${UUID}/promote`, { expected_agent_version: 1.5 })).toBe(422);
    expect(await status('POST', `/eval-runs/${UUID}/promote`, { expected_agent_version: 1, system_prompt: 'x' })).toBe(422);
  });

  it('rejects bad skill eval params and bodies with 422 before any handler logic', async () => {
    // Non-uuid ids, trials out of range, a missing host and an empty files list fail at the edge.
    expect(await status('GET', '/skills/nope/eval-cases')).toBe(422);
    expect(await status('GET', '/skills/nope/eval-overview')).toBe(422);
    expect(await status('POST', `/skills/${UUID}/eval-runs`, { host_agent_id: UUID, trials: 0 })).toBe(422);
    expect(await status('POST', `/skills/${UUID}/eval-runs`, { host_agent_id: UUID, trials: 6 })).toBe(422);
    expect(await status('POST', `/skills/${UUID}/eval-runs`, {})).toBe(422);
    expect(await status('POST', `/skills/${UUID}/eval-cases/import`, { files: [] })).toBe(422);
    expect(await status('POST', `/skills/${UUID}/eval-cases/import/preview`, { files: [{ name: '', content: '{}' }] })).toBe(422);
  });

  it('answers an import above 1 MB of content with a 422 naming the reason, not a 413', async () => {
    // 1.2 MB is above the content cap but below the route bodyLimit, and is rejected before any DB read.
    const res = await app.inject({
      method: 'POST',
      url: `/skills/${UUID}/eval-cases/import/preview`,
      payload: { files: [{ name: 'big.json', content: ' '.repeat(1_200_000) }] },
    });
    expect(res.statusCode).toBe(422);
    expect(res.json().error.details).toMatchObject({ reason: 'too_large', file: 'big.json' });
  });

  it('rejects non-JSON import content with 422 invalid_json and unknown versions', async () => {
    // Both reasons surface in the error details.
    const bad = await app.inject({
      method: 'POST',
      url: `/skills/${UUID}/eval-cases/import`,
      payload: { files: [{ name: 'a.json', content: '{oops' }] },
    });
    expect([bad.statusCode, bad.json().error.details.reason]).toEqual([422, 'invalid_json']);
    const ver = await app.inject({
      method: 'POST',
      url: `/skills/${UUID}/eval-cases/import`,
      payload: { files: [{ name: 'a.json', content: '{"schema_version":2}' }] },
    });
    expect([ver.statusCode, ver.json().error.details.reason]).toEqual([422, 'unknown_schema_version']);
  });
});
