import { describe, it, expect } from 'vitest';
import { compactFinding, latestReviewPerAgent, summarizeReview } from '../src/select';
import { finding, review } from './fake-api';

describe('summarizeReview', () => {
  const r = review({
    agent_name: 'Security Reviewer',
    findings: [
      finding({ severity: 'SUGGESTION', title: 's' }),
      finding({ severity: 'CRITICAL', title: 'c' }),
      finding({ severity: 'WARNING', title: 'w' }),
      finding({ severity: 'CRITICAL', title: 'dismissed', dismissed_at: '2026-12-01T00:00:00Z' }),
    ],
  });

  it('orders CRITICAL first and leaves out dismissed findings', () => {
    const s = summarizeReview(r, { limit: 10, offset: 0 });
    expect(s.findings.map((f) => f.title)).toEqual(['c', 'w', 's']);
    expect(s.counts).toEqual({ CRITICAL: 1, WARNING: 1, SUGGESTION: 1 });
  });

  it('filters by severity but keeps counts over all non-dismissed findings', () => {
    const s = summarizeReview(r, { severity: 'WARNING', limit: 10, offset: 0 });
    expect(s.findings.map((f) => f.title)).toEqual(['w']);
    expect(s.total).toBe(1);
    expect(s.counts).toEqual({ CRITICAL: 1, WARNING: 1, SUGGESTION: 1 });
  });

  it('pages the sorted findings with next_offset', () => {
    const first = summarizeReview(r, { limit: 2, offset: 0 });
    expect(first.findings).toHaveLength(2);
    expect(first.next_offset).toBe(2);
    const last = summarizeReview(r, { limit: 2, offset: 2 });
    expect(last.findings.map((f) => f.title)).toEqual(['s']);
    expect(last.next_offset).toBeNull();
  });
});

describe('latestReviewPerAgent', () => {
  it('keeps the newest review per agent and ignores summaries', () => {
    const picked = latestReviewPerAgent([
      review({ agent_id: 'a', agent_name: 'A', created_at: '2026-12-01T00:00:00Z', score: 1 }),
      review({ agent_id: 'a', agent_name: 'A', created_at: '2026-12-02T00:00:00Z', score: 2 }),
      review({ agent_id: 'b', agent_name: 'B', created_at: '2026-12-03T00:00:00Z', kind: 'summary' }),
    ]);
    expect(picked.map((p) => p.score)).toEqual([2]);
  });
});

describe('compactFinding', () => {
  it('caps a long rationale at 800 characters', () => {
    const c = compactFinding(finding({ rationale: 'x'.repeat(2000) }));
    expect(c.rationale).toHaveLength(800);
    expect(c.rationale.endsWith('…')).toBe(true);
    expect('suggestion' in c).toBe(false);
  });
});
