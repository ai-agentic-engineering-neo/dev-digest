import { describe, it, expect } from 'vitest';
import { getFindingsTool } from '../src/tools/get-findings';
import { finding, pr, repo, review, run } from './fake-api';
import { fakeDeps, fakeExtra, textOf } from './helpers';

const r = repo({ full_name: 'acme/api' });
const p = pr({ number: 3 });
const base = { repo: 'acme/api', pr: 3, limit: 10, offset: 0 };

describe('devdigest_get_findings', () => {
  it("returns each agent's latest review with CRITICAL findings first", async () => {
    const { deps } = fakeDeps({
      'GET /repos': () => ({ body: [r] }),
      'GET /repos/:id/pulls': () => ({ body: [p] }),
      'GET /pulls/:id/reviews': () => ({
        body: [
          review({
            agent_id: 'sec',
            agent_name: 'Security Reviewer',
            verdict: 'request_changes',
            findings: [finding({ severity: 'WARNING', title: 'w' }), finding({ severity: 'CRITICAL', title: 'sqli' })],
          }),
          review({ agent_id: 'gen', agent_name: 'General Reviewer', verdict: 'approve' }),
        ],
      }),
    });
    const res = await getFindingsTool(deps).handler(base, fakeExtra());
    expect(res.isError).toBeFalsy();
    const out = res.structuredContent as {
      reviews: { agent: string; findings: { title: string }[] }[];
    };
    expect(out.reviews.map((x) => x.agent)).toEqual(['General Reviewer', 'Security Reviewer']);
    expect(out.reviews[1]!.findings[0]!.title).toBe('sqli');
  });

  it('reports a still-running run_id as pending, not as an error', async () => {
    const runId = '11111111-1111-4111-8111-111111111111';
    const { deps } = fakeDeps({
      'GET /repos': () => ({ body: [r] }),
      'GET /repos/:id/pulls': () => ({ body: [p] }),
      'GET /pulls/:id/reviews': () => ({ body: [] }),
      'GET /pulls/:id/runs': () => ({ body: [run({ run_id: runId, status: 'running' })] }),
    });
    const res = await getFindingsTool(deps).handler({ ...base, run_id: runId }, fakeExtra());
    expect(res.isError).toBeFalsy();
    expect(res.structuredContent).toMatchObject({ reviews: [], pending_run: { run_id: runId, status: 'running' } });
    expect(textOf(res)).toContain('still running');
  });

  it('says a done run whose review is gone is not running', async () => {
    const runId = '33333333-3333-4333-8333-333333333333';
    const { deps } = fakeDeps({
      'GET /repos': () => ({ body: [r] }),
      'GET /repos/:id/pulls': () => ({ body: [p] }),
      'GET /pulls/:id/reviews': () => ({ body: [] }),
      'GET /pulls/:id/runs': () => ({ body: [run({ run_id: runId, status: 'done' })] }),
    });
    const res = await getFindingsTool(deps).handler({ ...base, run_id: runId }, fakeExtra());
    expect(res.isError).toBe(true);
    expect(textOf(res)).toContain('devdigest_run_agent_on_pr');
  });
});
