import { describe, it, expect } from 'vitest';
import type { FindingRecord, ReviewRecord } from '@devdigest/shared';
import { SmartDiffService } from '../src/modules/smart-diff/service.js';
import type { SmartDiffPullSource, SmartDiffReviewSource } from '../src/modules/smart-diff/ports.js';
import { NotFoundError } from '../src/platform/errors.js';

const finding = (file: string, start_line: number): FindingRecord => ({
  id: `${file}:${start_line}`,
  severity: 'WARNING',
  category: 'bug',
  title: 'A finding',
  file,
  start_line,
  end_line: start_line,
  rationale: 'Because.',
  suggestion: null,
  confidence: 0.9,
  kind: 'finding',
  trifecta_components: null,
  evidence: null,
  review_id: 'r',
  accepted_at: null,
  dismissed_at: null,
});

const review = (id: string, agent: string, findings: FindingRecord[]): ReviewRecord => ({
  id,
  pr_id: 'p1',
  agent_id: agent,
  run_id: null,
  kind: 'review',
  verdict: null,
  summary: null,
  score: null,
  model: null,
  created_at: '2026-01-01T00:00:00Z',
  findings,
});

function setup(reviews: ReviewRecord[]) {
  const calls = { reviews: 0 };
  const pulls: SmartDiffPullSource = {
    getById: async (_ws, id) => (id === 'p1' ? { id } : undefined),
    filesAndCommits: async () => ({
      files: [
        { path: 'src/a.ts', additions: 2, deletions: 0, patch: null },
        { path: 'src/b.ts', additions: 1, deletions: 1, patch: null },
      ],
    }),
  };
  const source: SmartDiffReviewSource = {
    reviewsForPull: async () => {
      calls.reviews += 1;
      return reviews;
    },
  };
  return { service: new SmartDiffService({ pulls, reviews: source }), calls };
}

describe('SmartDiffService.forPull', () => {
  it('unknown PR rejects with NotFoundError and never reads reviews', async () => {
    const { service, calls } = setup([]);
    await expect(service.forPull('ws', 'nope')).rejects.toBeInstanceOf(NotFoundError);
    expect(calls.reviews).toBe(0);
  });

  it('a PR with files and no reviews has empty finding_lines', async () => {
    const { service } = setup([]);
    const out = await service.forPull('ws', 'p1');
    expect(out.groups[0]!.files.map((f) => f.finding_lines)).toEqual([[], []]);
  });

  it('uses the newest review of each agent only', async () => {
    const { service } = setup([
      review('a2', 'A', [finding('src/a.ts', 5)]),
      review('b1', 'B', [finding('src/b.ts', 7)]),
      review('a1', 'A', [finding('src/a.ts', 99)]),
    ]);
    const files = (await service.forPull('ws', 'p1')).groups[0]!.files;
    expect(files.find((f) => f.path === 'src/a.ts')!.finding_lines).toEqual([5]);
    expect(files.find((f) => f.path === 'src/b.ts')!.finding_lines).toEqual([7]);
  });
});
