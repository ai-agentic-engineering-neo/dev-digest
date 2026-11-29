import { describe, it, expect } from 'vitest';
import { SmartDiff } from '@devdigest/shared';
import { GetSmartDiff } from '../src/modules/reviews/application/get-smart-diff.js';
import type { SmartDiffReader } from '../src/modules/reviews/application/ports.js';
import { classifyFile } from '../src/modules/reviews/domain/smart-diff.js';
import { toSmartDiffDto } from '../src/modules/reviews/http/smart-diff.dto.js';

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
      { agentId: 'one', findings: [finding(7), finding(3), finding(9, true)] },
      { agentId: 'one', findings: [finding(100)] },
      { agentId: 'two', findings: [finding(3), finding(4)] },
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

  it('rejects a PR of another workspace', async () => {
    await expect(useCase.execute({ workspaceId: 'other', prId: 'p' })).rejects.toThrow(
      'Pull request not found',
    );
  });
});
