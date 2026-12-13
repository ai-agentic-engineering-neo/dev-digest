import { describe, it, expect, beforeAll } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../src/server';
import { agent, blast, convention, finding, pr, repo, review, run } from './fake-api';
import { fakeDeps } from './helpers';

// Every non-error result goes through the SDK's outputSchema check here,
// which direct handler calls in the other tests skip.
const r = repo({ full_name: 'acme/api' });
const p = pr({ number: 3 });
const sec = agent({ name: 'Security Reviewer' });
const doneRun = '44444444-4444-4444-8444-444444444444';
const liveRun = '55555555-5555-4555-8555-555555555555';

describe('tool results pass SDK output validation', () => {
  const client = new Client({ name: 'test', version: '0' });

  beforeAll(async () => {
    const { deps } = fakeDeps({
      'GET /agents': () => ({ body: [sec] }),
      'GET /repos': () => ({ body: [r] }),
      'GET /repos/:id/pulls': () => ({ body: [p] }),
      'GET /repos/:id/conventions': () => ({
        body: { candidates: [convention()], sample_count: 1, last_scan_at: '2026-12-01T00:00:00Z' },
      }),
      'POST /pulls/:id/review': () => ({
        body: { pr_id: p.id, runs: [{ run_id: liveRun, agent_id: sec.id, agent_name: sec.name }], reviews: [] },
      }),
      'GET /pulls/:id/blast': () => ({ body: blast() }),
      'GET /pulls/:id/runs': () => ({ body: [run({ run_id: liveRun, agent_id: sec.id, status: 'running' })] }),
      'GET /pulls/:id/reviews': () => ({
        body: [
          review({
            run_id: doneRun,
            agent_id: sec.id,
            agent_name: sec.name,
            verdict: null,
            score: null,
            findings: [finding({ severity: 'CRITICAL', suggestion: 'Fix it.' })],
          }),
        ],
      }),
    });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await createServer(deps).connect(serverSide);
    await client.connect(clientSide);
  });

  const call = async (name: string, args: Record<string, unknown>) => {
    const res = await client.callTool({ name, arguments: args });
    expect(res.isError, JSON.stringify(res.content)).toBeFalsy();
    expect(res.structuredContent).toBeDefined();
    return res.structuredContent as Record<string, unknown>;
  };

  it('devdigest_get_conventions', async () => {
    expect((await call('devdigest_get_conventions', { repo: 'acme/api' })).conventions).toHaveLength(1);
  });

  it('devdigest_get_findings, latest reviews with a null verdict and score', async () => {
    expect((await call('devdigest_get_findings', { repo: 'acme/api', pr: 3 })).reviews).toHaveLength(1);
  });

  it('devdigest_get_findings, pending run', async () => {
    const out = await call('devdigest_get_findings', { repo: 'acme/api', pr: 3, run_id: liveRun });
    expect(out.pending_run).toEqual({ run_id: liveRun, status: 'running' });
  });

  it('devdigest_run_agent_on_pr, still running at the timeout', async () => {
    const out = await call('devdigest_run_agent_on_pr', { repo: 'acme/api', pr: 3, agent: 'Security Reviewer' });
    expect(out.status).toBe('running');
  });

  it('devdigest_get_blast_radius', async () => {
    const out = await call('devdigest_get_blast_radius', { repo: 'acme/api', pr: 3 });
    expect(out.downstream).toHaveLength(1);
    expect(out.pr).toBe(3);
  });
});
