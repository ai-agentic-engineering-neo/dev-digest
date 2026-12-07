import { describe, expect, it } from 'vitest';
import type { ApiFinding, ApiReview, ApiRunSummary } from '../src/api-schemas.js';
import { buildRunResult, compactFindings, countBySeverity } from '../src/compact.js';

const f = (over: Partial<ApiFinding>): ApiFinding => ({
  severity: 'WARNING',
  category: 'bug',
  title: 't',
  file: 'a.ts',
  start_line: 1,
  end_line: 2,
  rationale: 'r',
  confidence: 0.5,
  ...over,
});

const review = (findings: ApiFinding[], over: Partial<ApiReview> = {}): ApiReview => ({
  id: 'rev1',
  agent_id: 'a1',
  run_id: 'run1',
  agent_name: 'Sec',
  kind: 'review',
  verdict: 'request_changes',
  summary: 's',
  score: 40,
  created_at: '2026-01-01T00:00:00Z',
  findings,
  ...over,
});

const run: ApiRunSummary = {
  run_id: 'run1',
  agent_id: 'a1',
  agent_name: 'Sec',
  provider: 'openai',
  model: 'm',
  status: 'done',
  error: null,
  blockers: 2,
};

describe('compactFindings', () => {
  const all = [
    f({ severity: 'SUGGESTION', title: 's' }),
    f({ severity: 'CRITICAL', confidence: 0.6, title: 'c-low' }),
    f({ severity: 'CRITICAL', confidence: 0.9, title: 'c-high' }),
    f({ severity: 'WARNING', title: 'w' }),
  ];

  it('sorts CRITICAL to SUGGESTION, then confidence desc', () => {
    expect(compactFindings(all).items.map((i) => i.title)).toEqual(['c-high', 'c-low', 'w', 's']);
  });

  it('filters by severity_min and applies the limit with truncated', () => {
    expect(compactFindings(all, { severityMin: 'WARNING' }).items).toHaveLength(3);
    const cut = compactFindings(all, { limit: 2 });
    expect(cut.items).toHaveLength(2);
    expect(cut.truncated).toBe(true);
    expect(compactFindings(all, { limit: 4 }).truncated).toBe(false);
  });

  it('cuts rationale to 300 chars and drops suggestion/evidence fields', () => {
    const out = compactFindings([
      { ...f({ rationale: 'x'.repeat(500) }), suggestion: 'fix', evidence: [] } as ApiFinding,
    ]).items[0];
    expect(out?.rationale).toHaveLength(300);
    expect(out).not.toHaveProperty('suggestion');
    expect(out).not.toHaveProperty('evidence');
  });
});

describe('buildRunResult', () => {
  it('counts all findings even when the list is filtered', () => {
    const r = buildRunResult(review([f({ severity: 'CRITICAL' }), f({}), f({ severity: 'SUGGESTION' })]), run, {
      repo: 'a/b',
      pr: 1,
      severityMin: 'CRITICAL',
    });
    expect(r.counts).toEqual({ CRITICAL: 1, WARNING: 1, SUGGESTION: 1 });
    expect(r.total_findings).toBe(3);
    expect(r.findings).toHaveLength(1);
    expect(r.verdict).toEqual({ decision: 'request_changes', score: 40, blockers: 2, summary: 's' });
    expect(r.status).toBe('done');
  });

  it('gives blockers null for a review without a run (seeded review)', () => {
    const r = buildRunResult(review([], { run_id: null, agent_id: null }), null, { repo: 'a/b', pr: 1 });
    expect(r.verdict?.blockers).toBeNull();
    expect(r.run_id).toBeNull();
  });

  it('gives verdict null and a next_step for a done run without a review', () => {
    const r = buildRunResult(null, run, { repo: 'a/b', pr: 1 });
    expect(r.verdict).toBeNull();
    expect(r.next_step).toMatch(/deleted in DevDigest/);
    expect(r.run_id).toBe('run1');
  });

  it('cuts summary to 600 chars and maps an unknown decision to null', () => {
    const r = buildRunResult(review([], { summary: 'y'.repeat(900), verdict: 'weird' }), run, { repo: 'a/b', pr: 1 });
    expect(r.verdict?.summary).toHaveLength(600);
    expect(r.verdict?.decision).toBeNull();
  });

  it('countBySeverity counts each severity', () => {
    expect(countBySeverity([f({}), f({})])).toEqual({ CRITICAL: 0, WARNING: 2, SUGGESTION: 0 });
  });
});
