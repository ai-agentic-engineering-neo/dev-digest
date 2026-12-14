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
d('CI export rate limit', () => {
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

  it('answers 429 on the 6th export within a minute', async () => {
    const statuses: number[] = [];
    // Unknown agents: each call is a cheap 404 but counts against the limit.
    for (let i = 0; i < 6; i++) {
      statuses.push(
        (
          await app.inject({
            method: 'POST',
            url: `/agents/${randomUUID()}/export-ci`,
            payload: { repo: 'acme/payments-api', triggers: ['opened'] },
          })
        ).statusCode,
      );
    }
    // The first five reach the handler (404), the sixth is limited.
    expect(statuses.slice(0, 5)).toEqual([404, 404, 404, 404, 404]);
    expect(statuses[5]).toBe(429);
  });
});
