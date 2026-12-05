import { describe, it, expect } from 'vitest';
import { getBlastRadiusTool } from '../src/tools/get-blast-radius';
import { getConventionsTool } from '../src/tools/get-conventions';
import { convention, repo } from './fake-api';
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
  it('is an error that names devdigest_get_findings', async () => {
    const { deps } = fakeDeps({});
    const res = await getBlastRadiusTool(deps).handler({ repo: 'acme/api', pr: 3 }, fakeExtra());
    expect(res.isError).toBe(true);
    expect(textOf(res)).toContain('devdigest_get_findings');
  });
});
