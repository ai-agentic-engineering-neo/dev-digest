import { describe, it, expect } from 'vitest';
import { runAgentOnPrTool } from '../src/tools/run-agent-on-pr';
import { agent, finding, pr, repo, review, run } from './fake-api';
import { fakeDeps, fakeExtra, textOf } from './helpers';

const r = repo({ full_name: 'acme/api' });
const p = pr({ number: 3 });
const sec = agent({ name: 'Security Reviewer' });
const runId = '22222222-2222-4222-8222-222222222222';
const args = { repo: 'acme/api', pr: 3, agent: 'security reviewer' };

function routes(statuses: string[]) {
  let polls = 0;
  return {
    'GET /repos': () => ({ body: [r] }),
    'GET /repos/:id/pulls': () => ({ body: [p] }),
    'GET /agents': () => ({ body: [agent({ name: 'General Reviewer' }), sec] }),
    'POST /pulls/:id/review': () => ({
      body: { pr_id: p.id, runs: [{ run_id: runId, agent_id: sec.id, agent_name: sec.name }], reviews: [] },
    }),
    'GET /pulls/:id/runs': () => ({
      body: [run({ run_id: runId, agent_id: sec.id, status: statuses[Math.min(polls++, statuses.length - 1)] })],
    }),
    'GET /pulls/:id/reviews': () => ({
      body: [
        review({
          run_id: runId,
          agent_id: sec.id,
          agent_name: sec.name,
          verdict: 'request_changes',
          score: 40,
          findings: [finding({ severity: 'WARNING', title: 'w' }), finding({ severity: 'CRITICAL', title: 'sqli' })],
        }),
      ],
    }),
  };
}

describe('devdigest_run_agent_on_pr', () => {
  it('starts one run, waits for it and returns the verdict with CRITICAL first', async () => {
    const { deps, calls } = fakeDeps(routes(['running', 'done']));
    const res = await runAgentOnPrTool(deps).handler(args, fakeExtra());
    expect(res.isError).toBeFalsy();
    expect(res.structuredContent).toMatchObject({ run_id: runId, status: 'done', verdict: 'request_changes', score: 40 });
    expect((res.structuredContent as { findings: { title: string }[] }).findings[0]!.title).toBe('sqli');
    const posts = calls.filter((c) => c.method === 'POST');
    expect(posts).toHaveLength(1);
    expect(posts[0]!.body).toEqual({ agentId: sec.id });
  });

  it('refuses an unknown agent without starting a run', async () => {
    const { deps, calls } = fakeDeps(routes(['done']));
    const res = await runAgentOnPrTool(deps).handler({ ...args, agent: 'Perf' }, fakeExtra());
    expect(res.isError).toBe(true);
    expect(textOf(res)).toContain('General Reviewer, Security Reviewer');
    expect(textOf(res)).toContain('devdigest_list_agents');
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('returns status running, not an error, when the run outlasts the timeout', async () => {
    const { deps } = fakeDeps(routes(['running']));
    const res = await runAgentOnPrTool(deps).handler(args, fakeExtra());
    expect(res.isError).toBeFalsy();
    expect(res.structuredContent).toMatchObject({ run_id: runId, status: 'running', verdict: null, findings: [] });
    expect(textOf(res)).toContain('devdigest_get_findings');
  });

  it('keeps waiting through one failed poll', async () => {
    const base = routes(['done']);
    let calls = 0;
    const { deps } = fakeDeps({
      ...base,
      'GET /pulls/:id/runs': () =>
        calls++ === 0 ? { status: 503, body: { error: { code: 'unavailable', message: 'busy' } } } : base['GET /pulls/:id/runs'](),
    });
    const res = await runAgentOnPrTool(deps).handler(args, fakeExtra());
    expect(res.isError).toBeFalsy();
    expect(res.structuredContent).toMatchObject({ status: 'done' });
  });

  it('names the run_id when polling keeps failing', async () => {
    const { deps } = fakeDeps({
      ...routes(['running']),
      'GET /pulls/:id/runs': () => ({ status: 503, body: { error: { code: 'unavailable', message: 'busy' } } }),
    });
    const res = await runAgentOnPrTool(deps).handler(args, fakeExtra());
    expect(res.isError).toBe(true);
    expect(textOf(res)).toContain(runId);
    expect(textOf(res)).toContain('devdigest_get_findings');
  });

  it('counts the time spent resolving against the run timeout', async () => {
    const base = routes(['running']);
    let polls = 0;
    const fake = fakeDeps({
      ...base,
      'GET /repos/:id/pulls': () => {
        fake.advance(120_000);
        return base['GET /repos/:id/pulls']();
      },
      'GET /pulls/:id/runs': () => {
        polls++;
        return base['GET /pulls/:id/runs']();
      },
    });
    const res = await runAgentOnPrTool(fake.deps).handler(args, fakeExtra());
    expect(res.structuredContent).toMatchObject({ status: 'running' });
    expect(polls).toBe(1);
  });
});
