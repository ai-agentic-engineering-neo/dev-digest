import { afterEach, describe, expect, it } from 'vitest';
import {
  AGENT_ID,
  API_URL,
  RUN_ID,
  agent,
  envelope,
  finding,
  runResult,
  runRoutes,
  seq,
  setup,
  type Harness,
} from './helpers/fake-api.js';

let h: Harness | undefined;
afterEach(async () => {
  await h?.close();
  h = undefined;
});

const RUN_PATH = `GET /runs/${RUN_ID}`;
const ARGS = { repo: 'acme/payments-api', pr: 482, agent: 'Security Reviewer' };

function blockJson(text: string): { summary?: string; findings: Record<string, unknown>[] } {
  const m = /<devdigest-data kind="review" source="run:[^"]+">\n([\s\S]*?)\n<\/devdigest-data>/.exec(text);
  expect(m, 'review data block').not.toBeNull();
  return JSON.parse(m![1]!);
}

describe('run_agent_on_pr — outcome (DoD-9, DoD-11, DoD-13)', () => {
  it('resolves repo/PR/agent, starts the run, polls running → done and returns a compact verdict with <= 10 findings', async () => {
    const many = Array.from({ length: 12 }, (_, i) =>
      finding({ id: `f-${i}`, title: `Finding ${i}`, start_line: i + 1, rationale: `Message ${i}. Dropped tail.` }),
    );
    h = await setup({
      routes: runRoutes({
        [RUN_PATH]: seq({ body: runResult({ status: 'running' }) }, { body: runResult({ findings: many }) }),
      }),
    });
    // case-insensitive agent name
    const r = await h.call('run_agent_on_pr', { ...ARGS, agent: 'security reviewer' });

    expect(r.isError).toBe(false);
    expect(r.text).toContain('acme/payments-api#482');
    expect(r.text).toContain('done');
    expect(r.text).toContain('verdict request_changes');
    expect(r.text).toContain('score 55');
    expect(r.text.split('\n')[0]).toContain(`run ${RUN_ID}`);
    const data = blockJson(r.text);
    expect(data.summary).toBe('Summary of the review.');
    expect(data.findings).toHaveLength(10);
    expect(Object.keys(data.findings[0]!).sort()).toEqual(['file', 'line', 'message', 'severity', 'title']);
    expect(data.findings[0]!.message).toBe('Message 0.');
    expect(r.text).toMatch(/2 more — call get_findings\(run_id/);

    expect(h.calls.find((c) => c.method === 'POST')).toMatchObject({
      path: '/pulls/pr-1/review',
      body: { agentId: AGENT_ID },
    });
    expect(h.calls.filter((c) => c.path === `/runs/${RUN_ID}`)).toHaveLength(2);
    expect(h.sleep).toHaveBeenCalledWith(3_000, expect.anything());
  });

  it('done run with no summary and no findings still reports run id and verdict, without a data block', async () => {
    const base = runResult().review!;
    h = await setup({
      routes: runRoutes({ [RUN_PATH]: { body: runResult({ review: { ...base, summary: null, findings: [] } }) } }),
    });
    const r = await h.call('run_agent_on_pr', ARGS);

    expect(r.isError).toBe(false);
    expect(r.text).toContain(`run ${RUN_ID}`);
    expect(r.text).toContain('verdict request_changes');
    expect(r.text).not.toContain('<devdigest-data');
  });

  it('sends monotonic notifications/progress while waiting when the client gave a progressToken', async () => {
    h = await setup({
      routes: runRoutes({
        [RUN_PATH]: seq(
          { body: runResult({ status: 'running' }) },
          { body: runResult({ status: 'running' }) },
          { body: runResult({ status: 'running' }) },
          { body: runResult() },
        ),
      }),
    });
    const seen: { progress: number; total?: number | undefined }[] = [];
    const res = await h.client.callTool({ name: 'run_agent_on_pr', arguments: ARGS }, undefined, {
      onprogress: (p) => seen.push({ progress: p.progress, total: p.total }),
    });
    expect(res.isError).not.toBe(true);
    expect(seen).toHaveLength(3);
    const values = seen.map((s) => s.progress);
    expect([...values].sort((a, b) => a - b)).toEqual(values);
    expect(new Set(values).size).toBe(values.length);
    expect(seen[0]!.total).toBe(300);
  });

  it('marks a disabled agent in the header but still runs it', async () => {
    h = await setup({
      routes: runRoutes({
        'GET /agents': { body: [agent({ enabled: false })] },
        [RUN_PATH]: { body: runResult() },
      }),
    });
    const r = await h.call('run_agent_on_pr', ARGS);
    expect(r.isError).toBe(false);
    expect(r.text).toContain('agent is disabled in DevDigest');
  });

  it('after 5 minutes returns {run_id, running} with a get_findings hint and never calls /cancel', async () => {
    h = await setup({ routes: runRoutes({ [RUN_PATH]: { body: runResult({ status: 'running' }) } }) });
    const r = await h.call('run_agent_on_pr', ARGS);

    expect(r.isError).toBe(false);
    expect(r.text).toContain(RUN_ID);
    expect(r.text).toMatch(/status: running/);
    expect(r.text).toContain('get_findings');
    expect(h.clock.now - 1_000_000).toBeGreaterThanOrEqual(300_000);
    expect(h.calls.some((c) => c.path.includes('/cancel'))).toBe(false);
    expect(h.calls.every((c) => c.method === 'GET' || c.path === '/pulls/pr-1/review')).toBe(true);
  });

  it('client abort stops waiting without calling /runs/:id/cancel', async () => {
    const ctrl = new AbortController();
    let sleepCalls = 0;
    let sleepSettled!: () => void;
    const sleepDone = new Promise<void>((r) => (sleepSettled = r));
    h = await setup({
      routes: runRoutes({ [RUN_PATH]: { body: runResult({ status: 'running' }) } }),
      sleep: (_ms, signal) =>
        new Promise<void>((resolve) => {
          sleepCalls += 1;
          const done = () => {
            resolve();
            sleepSettled();
          };
          ctrl.abort();
          if (signal?.aborted) return done();
          signal?.addEventListener('abort', done, { once: true });
        }),
    });
    await expect(
      h.client.callTool({ name: 'run_agent_on_pr', arguments: ARGS }, undefined, { signal: ctrl.signal }),
    ).rejects.toBeDefined();
    // Deterministic: wait for the server-side sleep to resolve on abort, then one macrotask
    // so the loop can (wrongly) issue another request if it did not observe the abort.
    await sleepDone;
    await new Promise((r) => setImmediate(r));

    expect(sleepCalls).toBe(1);
    expect(h.calls.some((c) => c.path.includes('/cancel'))).toBe(false);
    expect(h.calls.filter((c) => c.path === `/runs/${RUN_ID}`).length).toBeLessThanOrEqual(1);
  });
});

describe('run_agent_on_pr — errors lead forward (DoD-12)', () => {
  it('unknown agent → list_agents', async () => {
    h = await setup({ routes: runRoutes() });
    const r = await h.call('run_agent_on_pr', { ...ARGS, agent: 'Nope' });
    expect(r.isError).toBe(true);
    expect(r.text).toContain('Nope');
    expect(r.text).toContain('list_agents');
    expect(h.calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('ambiguous agent name lists the candidate ids', async () => {
    h = await setup({
      routes: runRoutes({ 'GET /agents': { body: [agent({ id: 'a-1' }), agent({ id: 'a-2' })] } }),
    });
    const r = await h.call('run_agent_on_pr', ARGS);
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/ambiguous/i);
    expect(r.text).toContain('a-1');
    expect(r.text).toContain('a-2');
    expect(h.calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('repo not connected → add it in the DevDigest UI', async () => {
    h = await setup({ routes: runRoutes({ 'GET /repos': { body: [] } }) });
    const r = await h.call('run_agent_on_pr', ARGS);
    expect(r.isError).toBe(true);
    expect(r.text).toContain('acme/payments-api');
    expect(r.text).toContain('DevDigest UI');
  });

  it('PR missing → check the number or the GitHub token', async () => {
    h = await setup({ routes: runRoutes({ 'GET /repos/repo-1/pulls': { body: [] } }) });
    const r = await h.call('run_agent_on_pr', ARGS);
    expect(r.isError).toBe(true);
    expect(r.text).toContain('#482');
    expect(r.text).toMatch(/GitHub token/);
  });

  it('429 on start → wait ~60 s or use get_findings', async () => {
    h = await setup({
      routes: runRoutes({ 'POST /pulls/pr-1/review': envelope(429, 'rate_limited', 'Too many requests') }),
    });
    const r = await h.call('run_agent_on_pr', ARGS);
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/60 s/);
    expect(r.text).toContain('get_findings');
  });

  it('429 while polling backs off 10 s and then returns the result', async () => {
    h = await setup({
      routes: runRoutes({
        [RUN_PATH]: seq(envelope(429, 'rate_limited', 'slow down'), { body: runResult() }),
      }),
    });
    const r = await h.call('run_agent_on_pr', ARGS);
    expect(r.isError).toBe(false);
    expect(r.text).toContain('verdict request_changes');
    expect(h.sleep).toHaveBeenCalledWith(10_000, expect.anything());
  });

  it('failed run → isError with the run id, the reason and what to check', async () => {
    h = await setup({
      routes: runRoutes({ [RUN_PATH]: { body: runResult({ status: 'failed', error: 'Invalid API key for provider' }) } }),
    });
    const r = await h.call('run_agent_on_pr', ARGS);
    expect(r.isError).toBe(true);
    expect(r.text).toContain(RUN_ID);
    expect(r.text).toContain('failed');
    expect(r.text).toContain('Invalid API key for provider');
    expect(r.text).toMatch(/Settings/);
  });

  it('cancelled run is a non-error result that says so', async () => {
    h = await setup({ routes: runRoutes({ [RUN_PATH]: { body: runResult({ status: 'cancelled' }) } }) });
    const r = await h.call('run_agent_on_pr', ARGS);
    expect(r.isError).toBe(false);
    expect(r.text).toMatch(/status: cancelled/);
    expect(r.text).toContain(RUN_ID);
  });

  it('API unreachable → how to start it / DEVDIGEST_API_URL', async () => {
    h = await setup({
      routes: {},
      fetchImpl: async () => {
        throw new TypeError('fetch failed');
      },
    });
    const r = await h.call('run_agent_on_pr', ARGS);
    expect(r.isError).toBe(true);
    expect(r.text).toContain(API_URL);
    expect(r.text).toContain('./scripts/dev.sh');
    expect(r.text).toContain('DEVDIGEST_API_URL');
  });

  it('unexpected API shape → rebuild hint, no raw body', async () => {
    h = await setup({ routes: runRoutes({ [RUN_PATH]: { body: { bogus: true } } }) });
    const r = await h.call('run_agent_on_pr', ARGS);
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/Unexpected response/);
    expect(r.text).toContain('npm run build');
    expect(r.text).not.toContain('bogus');
  });
});
