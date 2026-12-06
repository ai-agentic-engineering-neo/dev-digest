import { describe, expect, it } from 'vitest';
import { DevDigestApi } from '../src/api.js';
import { waitForRun } from '../src/wait.js';
import { makeFetchDouble } from './fetch-double.js';

const runRow = (status: string) => ({
  run_id: 'r1',
  agent_id: 'a1',
  agent_name: 'X',
  provider: 'openai',
  model: 'm',
  status,
  error: null,
  blockers: null,
});

function clock() {
  let t = 0;
  return { now: () => t, sleep: async (ms: number) => void (t += ms) };
}

function setup(statuses: string[]) {
  let i = 0;
  const d = makeFetchDouble({
    'GET /pulls/p1/runs': () => [runRow(statuses[Math.min(i++, statuses.length - 1)] as string)],
  });
  return { d, api: new DevDigestApi({ baseUrl: 'http://localhost:3001', fetch: d.fetch }) };
}

describe('waitForRun', () => {
  it('returns done on the third poll and reports progress each time', async () => {
    const { d, api } = setup(['running', 'running', 'done']);
    const c = clock();
    const progress: number[] = [];
    const out = await waitForRun(api, 'p1', 'r1', {
      waitMs: 100_000,
      intervalMs: 4000,
      ...c,
      onProgress: (e) => void progress.push(e),
    });
    expect(out.finished).toBe(true);
    expect(out.run?.status).toBe('done');
    expect(d.count('GET', '/pulls/p1/runs')).toBe(3);
    expect(progress).toEqual([0, 4000]);
  });

  it('returns running (not finished) when the wait budget is used up', async () => {
    const { api } = setup(['running']);
    const out = await waitForRun(api, 'p1', 'r1', { waitMs: 5000, intervalMs: 4000, ...clock() });
    expect(out.finished).toBe(false);
    expect(out.run?.status).toBe('running');
  });

  it('stops on abort without finishing', async () => {
    const { d, api } = setup(['running']);
    const ac = new AbortController();
    const c = clock();
    const out = await waitForRun(api, 'p1', 'r1', {
      waitMs: 100_000,
      intervalMs: 4000,
      now: c.now,
      sleep: async (ms) => {
        await c.sleep(ms);
        ac.abort();
      },
      signal: ac.signal,
    });
    expect(out.finished).toBe(false);
    expect(d.count('GET', '/pulls/p1/runs')).toBe(1);
  });

  it('treats failed as terminal and never calls a cancel endpoint', async () => {
    const { d, api } = setup(['failed']);
    const out = await waitForRun(api, 'p1', 'r1', { waitMs: 100_000, intervalMs: 4000, ...clock() });
    expect(out.finished).toBe(true);
    expect(d.calls.some((x) => x.path.includes('cancel'))).toBe(false);
    expect(d.calls.every((x) => x.method === 'GET')).toBe(true);
  });
});
