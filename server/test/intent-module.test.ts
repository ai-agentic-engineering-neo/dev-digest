import { afterAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/platform/config.js';
import { Container } from '../src/platform/container.js';
import { createDb } from '../src/db/client.js';
import { intentForReview, makeIntentModule } from '../src/modules/intent/module.js';

/**
 * Composition: the intent routes and the review executor must share ONE
 * IntentService per app, so its single-flight map spans both entry points
 * (the one-call behaviour itself is in intent-service.test.ts). No queries
 * run: postgres-js connects lazily.
 */
const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
const handle = createDb(config.databaseUrl);
afterAll(() => handle.close());

describe('intent module composition', () => {
  it('gives the routes and the review executor the same IntentService per container', () => {
    const container = new Container(config, handle.db);
    const forRoutes = makeIntentModule(container).service;
    expect(makeIntentModule(container).service).toBe(forRoutes);
    expect(intentForReview(container)).toBe(forRoutes);
  });

  it('builds a separate IntentService for another app (container)', () => {
    const a = new Container(config, handle.db);
    const b = new Container(config, handle.db);
    expect(intentForReview(a)).not.toBe(intentForReview(b));
  });
});
