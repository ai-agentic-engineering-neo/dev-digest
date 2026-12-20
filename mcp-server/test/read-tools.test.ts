import { describe, it, expect } from 'vitest';
import { getBlastRadiusTool } from '../src/tools/get-blast-radius';
import { getConventionsTool } from '../src/tools/get-conventions';
import { blast, convention, pr, repo } from './fake-api';
import { fakeDeps, fakeExtra, textOf } from './helpers';

describe('devdigest_get_conventions', () => {
  const r = repo({ full_name: 'acme/api' });

  it('returns only accepted conventions', async () => {
    const { deps } = fakeDeps({
      'GET /repos': () => ({ body: [r] }),
      'GET /repos/:id/conventions': () => ({
        body: {
          candidates: [
            convention({ rule: 'accepted rule' }),
            convention({ rule: 'pending rule', status: 'pending', accepted: false }),
            convention({ rule: 'rejected rule', status: 'rejected', accepted: false }),
          ],
          sample_count: 3,
          last_scan_at: '2026-12-01T00:00:00Z',
        },
      }),
    });
    const res = await getConventionsTool(deps).handler({ repo: 'acme/api' }, fakeExtra());
    expect(res.isError).toBeFalsy();
    const out = res.structuredContent as { conventions: { rule: string }[] };
    expect(out.conventions.map((c) => c.rule)).toEqual(['accepted rule']);
    expect(JSON.stringify(out)).not.toContain('evidence_snippet');
  });

  it('answers an empty set as a result with a hint, not an error', async () => {
    const { deps } = fakeDeps({
      'GET /repos': () => ({ body: [r] }),
      'GET /repos/:id/conventions': () => ({ body: { candidates: [], sample_count: null, last_scan_at: null } }),
    });
    const res = await getConventionsTool(deps).handler({ repo: 'acme/api' }, fakeExtra());
    expect(res.isError).toBeFalsy();
    expect(res.structuredContent).toMatchObject({ conventions: [] });
    expect(textOf(res)).toContain('Conventions page');
  });
});

describe('devdigest_get_blast_radius', () => {
  const r = repo({ full_name: 'acme/api' });
  const p = pr({ number: 3 });
  const routes = (body: unknown) => ({
    'GET /repos': () => ({ body: [r] }),
    'GET /repos/:id/pulls': () => ({ body: [p] }),
    'GET /pulls/:id/blast': () => ({ body }),
  });

  it('returns the blast map with the repo and PR number', async () => {
    const map = blast();
    const { deps } = fakeDeps(routes(map));
    const res = await getBlastRadiusTool(deps).handler({ repo: 'acme/api', pr: 3 }, fakeExtra());
    expect(res.isError).toBeFalsy();
    expect(res.structuredContent).toMatchObject({ repo: 'acme/api', pr: 3, downstream: map.downstream });
    expect(textOf(res)).toContain(map.summary);
  });

  it('answers a degraded index as a result with a resync hint, not an error', async () => {
    const { deps } = fakeDeps(
      routes(blast({ changed_symbols: [], downstream: [], degraded: true, reason: 'no_data' })),
    );
    const res = await getBlastRadiusTool(deps).handler({ repo: 'acme/api', pr: 3 }, fakeExtra());
    expect(res.isError).toBeFalsy();
    expect(textOf(res)).toContain('Next:');
    expect(textOf(res)).toContain('Resync');
  });

  it('is an error listing the known PR numbers for an unknown PR', async () => {
    const { deps } = fakeDeps(routes(blast()));
    const res = await getBlastRadiusTool(deps).handler({ repo: 'acme/api', pr: 99 }, fakeExtra());
    expect(res.isError).toBe(true);
    expect(textOf(res)).toContain('3');
  });
});
