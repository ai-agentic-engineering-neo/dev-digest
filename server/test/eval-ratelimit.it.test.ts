import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

/** The rate limiter is only registered outside NODE_ENV=test, so this runs as development. */
d('eval run-start rate limit (AC-63)', () => {
  let pg: PgFixture;
  let app: FastifyInstance;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'development', LOG_LEVEL: 'silent' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: { secrets: { get: async () => undefined } as never },
    });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  it('answers 429 on the 6th run start within a minute', async () => {
    const statuses: number[] = [];
    // Unknown agent ids: each call is a cheap 404, but every call counts against the limit.
    for (let i = 0; i < 6; i++) {
      statuses.push((await app.inject({ method: 'POST', url: `/agents/${randomUUID()}/eval-runs`, payload: {} })).statusCode);
    }
    // The first five reach the handler (404), the sixth is limited (assert the status, not the code).
    expect(statuses.slice(0, 5)).toEqual([404, 404, 404, 404, 404]);
    expect(statuses[5]).toBe(429);
  });

  it('does not rate-limit the polling route', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 8; i++) {
      statuses.push((await app.inject({ method: 'GET', url: `/eval-runs/${randomUUID()}` })).statusCode);
    }
    // Eight polls in a row are all plain 404s, never 429.
    expect(statuses.every((s) => s === 404)).toBe(true);
  });

  it('answers 429 on the 6th promote within a minute', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      statuses.push(
        (await app.inject({ method: 'POST', url: `/eval-runs/${randomUUID()}/promote`, payload: { expected_agent_version: 1 } })).statusCode,
      );
    }
    // Unknown runs are 404s; the sixth call is limited (assert the status, not the code).
    expect(statuses.slice(0, 5)).toEqual([404, 404, 404, 404, 404]);
    expect(statuses[5]).toBe(429);
  });

  it('answers 429 on the 6th skill run start and never limits the skill overview', async () => {
    const statuses: number[] = [];
    // Unknown skill ids: each start is a cheap 404 that still counts against the limit.
    for (let i = 0; i < 6; i++) {
      statuses.push(
        (await app.inject({ method: 'POST', url: `/skills/${randomUUID()}/eval-runs`, payload: { host_agent_id: randomUUID() } })).statusCode,
      );
    }
    // The first five reach the handler (404), the sixth is limited.
    expect(statuses.slice(0, 5)).toEqual([404, 404, 404, 404, 404]);
    expect(statuses[5]).toBe(429);
    const polls: number[] = [];
    for (let i = 0; i < 8; i++) {
      polls.push((await app.inject({ method: 'GET', url: `/skills/${randomUUID()}/eval-overview` })).statusCode);
    }
    // The polled overview is never limited.
    expect(polls.every((s) => s === 404)).toBe(true);
  });
});
