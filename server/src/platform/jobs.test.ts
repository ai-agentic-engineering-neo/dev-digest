import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../db/client.js';
import { JobRunner } from './jobs.js';

/** Minimal stand-in for the Drizzle calls JobRunner makes; records every `set()`. */
function fakeDb() {
  const updates: Record<string, unknown>[] = [];
  const db = {
    insert: () => ({
      values: () => ({ returning: async () => [{ id: 'job-1' }] }),
    }),
    update: () => ({
      set: (patch: Record<string, unknown>) => {
        updates.push(patch);
        return { where: async () => undefined };
      },
    }),
  };
  return { db: db as unknown as Db, updates };
}

describe('JobRunner', () => {
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown) => unhandled.push(reason);

  beforeEach(() => {
    unhandled.length = 0;
    process.on('unhandledRejection', onUnhandled);
  });
  afterEach(() => {
    process.off('unhandledRejection', onUnhandled);
  });

  it('a failed fire-and-forget job does not raise an unhandled rejection', async () => {
    const { db, updates } = fakeDb();
    const runner = new JobRunner(db, { retries: 0, timeoutMs: 0 });
    runner.register('boom', async () => {
      throw new Error('clone failed');
    });

    await runner.enqueue('ws-1', 'boom', {}); // caller ignores `done`, like repos/service.ts
    await runner.onIdle();
    await new Promise((r) => setTimeout(r, 10)); // let Node emit unhandledRejection, if any

    expect(unhandled).toEqual([]);
    expect(updates.at(-1)).toMatchObject({ status: 'failed', error: 'clone failed' });
  });

  it('callers that await `done` still get the rejection', async () => {
    const { db } = fakeDb();
    const runner = new JobRunner(db, { retries: 0, timeoutMs: 0 });
    runner.register('boom', async () => {
      throw new Error('clone failed');
    });

    const job = await runner.enqueue('ws-1', 'boom', {});
    await expect(job.done).rejects.toThrow('clone failed');
  });

  it('marks a successful job done', async () => {
    const { db, updates } = fakeDb();
    const runner = new JobRunner(db, { retries: 0, timeoutMs: 0 });
    runner.register('ok', async () => {});

    const job = await runner.enqueue('ws-1', 'ok', {});
    await job.done;

    expect(updates.at(-1)).toMatchObject({ status: 'done' });
  });
});
