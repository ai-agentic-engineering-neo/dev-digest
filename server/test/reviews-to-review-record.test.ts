import { describe, it, expect } from 'vitest';
import { ReviewRecord } from '@devdigest/shared';
import { toReviewRecord, type ReviewDto } from '../src/modules/reviews/helpers.js';

const dto = (verdict: string | null): ReviewDto => ({
  id: 'rev-1',
  pr_id: 'pr-1',
  agent_id: 'a-1',
  run_id: 'run-1',
  agent_name: 'Security',
  kind: 'review',
  verdict,
  summary: 'ok',
  score: 80,
  model: 'm',
  created_at: '2026-12-02T10:00:00.000Z',
  findings: [],
});

describe('toReviewRecord', () => {
  it('keeps a known verdict and yields a record valid against the shared contract', () => {
    const rec = toReviewRecord(dto('request_changes'));
    expect(rec.verdict).toBe('request_changes');
    expect(ReviewRecord.safeParse(rec).success).toBe(true);
  });

  it('turns an unknown legacy verdict into null instead of failing response serialization', () => {
    const rec = toReviewRecord(dto('needs_work'));
    expect(rec.verdict).toBeNull();
    expect(ReviewRecord.safeParse(rec).success).toBe(true);
    expect(toReviewRecord(dto(null)).verdict).toBeNull();
  });
});
