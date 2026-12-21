import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../src/db/client.js';
import { JobRunner } from '../src/platform/jobs.js';

/**
 * A failed background job must not stop the API: most callers of `enqueue`
 * ignore `done`, and Node exits on an unhandled rejection.
 */
const WORKSPACE_ID = 'workspace-1';

/** Accepts the queries JobRunner makes and records the job statuses it saves. */
function createFakeDb() {
  const savedStatuses: string[] = [];

  function createInsertedRow() {
    return {
      returning: async () => {
        return [{ id: 'job-1' }];
      },
    };
  }

  function saveStatus(values: { status?: string }) {
    if (values.status) {
      savedStatuses.push(values.status);
    }

    return { where: async () => {} };
  }

  const db = {
    insert: () => {
      return { values: createInsertedRow };
    },
    update: () => {
      return { set: saveStatus };
    },
  };

  return { db: db as unknown as Db, savedStatuses };
}

/** Node reports unhandled rejections after the microtask queue is empty. */
async function waitForRejectionCheck(): Promise<void> {
  await new Promise((resolve) => {
    setTimeout(resolve, 20);
  });
}

describe('JobRunner failures', () => {
  const handleUnhandledRejection = vi.fn();

  beforeEach(() => {
    handleUnhandledRejection.mockClear();
    process.on('unhandledRejection', handleUnhandledRejection);
  });

  afterEach(() => {
    process.off('unhandledRejection', handleUnhandledRejection);
  });

  it('reports a failed job instead of leaving an unhandled rejection', async () => {
    const { db, savedStatuses } = createFakeDb();
    const error = new Error('Authentication failed');
    const reportFailure = vi.fn();

    const jobs = new JobRunner(db);
    jobs.setFailureListener(reportFailure);
    jobs.register('clone', async () => {
      throw error;
    });

    await jobs.enqueue(WORKSPACE_ID, 'clone', {});
    await jobs.onIdle();
    await waitForRejectionCheck();

    expect(handleUnhandledRejection).not.toHaveBeenCalled();
    expect(reportFailure).toHaveBeenCalledTimes(1);
    expect(reportFailure).toHaveBeenCalledWith({ jobId: 'job-1', kind: 'clone', error });
    expect(savedStatuses).toEqual(['running', 'failed']);
  });

  it('stays safe when no failure listener is set', async () => {
    const jobs = new JobRunner(createFakeDb().db);
    jobs.register('clone', async () => {
      throw new Error('Authentication failed');
    });

    await jobs.enqueue(WORKSPACE_ID, 'clone', {});
    await jobs.onIdle();
    await waitForRejectionCheck();

    expect(handleUnhandledRejection).not.toHaveBeenCalled();
  });

  it('still rejects `done` for a caller that awaits it', async () => {
    const jobs = new JobRunner(createFakeDb().db);
    jobs.register('clone', async () => {
      throw new Error('Authentication failed');
    });

    const job = await jobs.enqueue(WORKSPACE_ID, 'clone', {});

    await expect(job.done).rejects.toThrow('Authentication failed');
  });

  it('does not report a job that succeeds', async () => {
    const { db, savedStatuses } = createFakeDb();
    const reportFailure = vi.fn();

    const jobs = new JobRunner(db);
    jobs.setFailureListener(reportFailure);
    jobs.register('clone', async () => {});

    const job = await jobs.enqueue(WORKSPACE_ID, 'clone', {});
    await job.done;

    expect(reportFailure).not.toHaveBeenCalled();
    expect(savedStatuses).toEqual(['running', 'done']);
  });
});
