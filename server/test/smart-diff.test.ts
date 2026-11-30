import { describe, it, expect } from 'vitest';
import { SmartDiff } from '@devdigest/shared';
import { GetSmartDiff } from '../src/modules/reviews/application/get-smart-diff.js';
import type { SmartDiffReader } from '../src/modules/reviews/application/ports.js';
import { classifyFile } from '../src/modules/reviews/domain/smart-diff.js';
import { toSmartDiffDto } from '../src/modules/reviews/http/smart-diff.dto.js';
import { LATEST_REVIEW_CASES } from './fixtures/latest-review-cases.js';

describe('pickLatestReviews', () => {
  it.each(LATEST_REVIEW_CASES)('$name', async ({ reviews, picked }) => {
    // Imported here so that a failure of this module stays inside these cases.
    const { pickLatestReviews } = await import('../src/modules/reviews/domain/latest-reviews.js');
    expect(pickLatestReviews(reviews).map((r) => r.id)).toEqual(picked);
  });
});

describe('classifyFile', () => {
  it.each([
    ['server/src/modules/reviews/service.ts', 'core'],
    ['client/src/app/page.tsx', 'core'],
    ['server/src/a.test.ts', 'tests'],
    ['client/src/A.test.tsx', 'tests'],
    ['server/test/a.it.test.ts', 'tests'],
    ['src/a.spec.ts', 'tests'],
    ['e2e/README.md', 'tests'],
    ['src/__tests__/a.ts', 'tests'],
    ['src/__tests__/__snapshots__/a.ts.snap', 'boilerplate'],
    ['src/__tests__/a.snap', 'boilerplate'],
    ['src/index.ts', 'wiring'],
    ['client/next.config.mjs', 'wiring'],
    ['server/tsconfig.build.json', 'wiring'],
    ['.eslintrc.json', 'wiring'],
    ['.env.example', 'wiring'],
    ['docker-compose.dev.yml', 'wiring'],
    ['.github/workflows/ci.yml', 'wiring'],
    ['.claude/skills/zod/SKILL.md', 'wiring'],
    ['README.md', 'docs'],
    ['server/docs/arch.png', 'docs'],
    ['LICENSE', 'docs'],
    ['pnpm-lock.yaml', 'boilerplate'],
    ['reviewer-core/package-lock.json', 'boilerplate'],
    ['Cargo.lock', 'boilerplate'],
    ['dist/index.js', 'boilerplate'],
    ['build/out.js', 'boilerplate'],
    ['src/api.generated.ts', 'boilerplate'],
    ['public/app.min.js', 'boilerplate'],
    ['CHANGELOG.md', 'docs'],
    ['server/tests/a.ts', 'tests'],
    ['yarn.lock', 'boilerplate'],
    ['package.json', 'wiring'],
    ['client/package.json', 'wiring'],
    ['dist/package.json', 'boilerplate'],
    ['server/src/db/migrations/meta/_journal.json', 'boilerplate'],
    ['server/src/db/migrations/0001_x.sql', 'core'],
  ])('%s -> %s', (path, role) => {
    expect(classifyFile(path)).toBe(role);
  });
});

describe('GetSmartDiff', () => {
  const finding = (startLine: number, dismissed = false) => ({ file: 'src/a.ts', startLine, dismissed });
  const reader: SmartDiffReader = {
    pullExists: async (workspaceId) => workspaceId === 'ws',
    listFiles: async () => [
      { path: 'pnpm-lock.yaml', additions: 5, deletions: 1 },
      { path: 'src/a.ts', additions: 2, deletions: 0 },
    ],
    listReviewFindings: async () => [
      { agentId: 'one', kind: 'review', findings: [finding(7), finding(3), finding(9, true)] },
      { agentId: 'one', kind: 'review', findings: [finding(100)] },
      { agentId: 'two', kind: 'review', findings: [finding(3), finding(4)] },
    ],
  };
  const useCase = new GetSmartDiff({ reader });

  it('returns the five groups in order with lines of the latest review per agent', async () => {
    const dto = SmartDiff.parse(toSmartDiffDto(await useCase.execute({ workspaceId: 'ws', prId: 'p' })));
    expect(dto.groups.map((g) => g.role)).toEqual(['core', 'tests', 'wiring', 'docs', 'boilerplate']);
    expect(dto.groups[0]!.files[0]!.finding_lines).toEqual([3, 4, 7]);
    expect(dto.groups[4]!.files[0]!.path).toBe('pnpm-lock.yaml');
    expect(dto.split_suggestion.total_lines).toBe(8);
  });

  const linesOf = async (reviews: Awaited<ReturnType<SmartDiffReader['listReviewFindings']>>) => {
    const only = new GetSmartDiff({ reader: { ...reader, listReviewFindings: async () => reviews } });
    const dto = toSmartDiffDto(await only.execute({ workspaceId: 'ws', prId: 'p' }));
    return dto.groups[0]!.files[0]!.finding_lines;
  };

  it('includes the lines of the newest review without an agent, not of older ones', async () => {
    expect(
      await linesOf([
        { agentId: null, kind: 'review', findings: [finding(20)] },
        { agentId: 'one', kind: 'review', findings: [finding(10)] },
        { agentId: null, kind: 'review', findings: [finding(30)] },
      ]),
    ).toEqual([10, 20]);
  });

  it('ignores a summary, even one newer than the review of the same agent', async () => {
    expect(
      await linesOf([
        { agentId: 'one', kind: 'summary', findings: [finding(40)] },
        { agentId: 'one', kind: 'review', findings: [finding(10)] },
      ]),
    ).toEqual([10]);
  });

  it('rejects a PR of another workspace', async () => {
    await expect(useCase.execute({ workspaceId: 'other', prId: 'p' })).rejects.toThrow(
      'Pull request not found',
    );
  });
});
