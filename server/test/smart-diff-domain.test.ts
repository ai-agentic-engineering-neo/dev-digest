import { describe, expect, it } from 'vitest';
import {
  buildSmartDiff,
  classifyFile,
  selectFindingLocations,
  type FindingLocationRow,
} from '../src/modules/smart-diff/domain.js';
import { SMART_DIFF_ROLE_ORDER } from '../src/modules/smart-diff/constants.js';

describe('classifyFile', () => {
  it.each([
    // boilerplate
    ['server/pnpm-lock.yaml', 'boilerplate'],
    ['yarn.lock', 'boilerplate'],
    ['Cargo.lock', 'boilerplate'],
    ['client/package-lock.json', 'boilerplate'],
    ['dist/app.js', 'boilerplate'],
    ['build/index.html', 'boilerplate'],
    ['x/__tests__/__snapshots__/x.snap', 'boilerplate'],
    ['api.generated.ts', 'boilerplate'],
    ['vendor/a.min.js', 'boilerplate'],
    // tests
    ['server/test/foo.it.test.ts', 'tests'],
    ['src/a.test.tsx', 'tests'],
    ['src/a.spec.ts', 'tests'],
    ['tests/x.ts', 'tests'],
    ['src/__tests__/a.ts', 'tests'],
    ['e2e/README.md', 'tests'],
    // wiring
    ['client/src/components/diff-viewer/index.ts', 'wiring'],
    ['lib/index.js', 'wiring'],
    ['vitest.config.ts', 'wiring'],
    ['server/tsconfig.json', 'wiring'],
    ['tsconfig.build.json', 'wiring'],
    ['.eslintrc.cjs', 'wiring'],
    ['.env.example', 'wiring'],
    ['docker-compose.yml', 'wiring'],
    ['.github/workflows/ci.yml', 'wiring'],
    ['.claude/skills/security/SKILL.md', 'wiring'],
    // docs
    ['docs/specs/x.md', 'docs'],
    ['docs/diagram.png', 'docs'],
    ['server/INSIGHTS.md', 'docs'],
    ['README', 'docs'],
    ['CHANGELOG.md', 'docs'],
    ['LICENSE', 'docs'],
    // core
    ['server/src/modules/smart-diff/domain.ts', 'core'],
    ['client/package.json', 'core'],
    ['server/dist/x.js', 'core'],
    ['src/testing-utils.ts', 'core'],
  ])('%s → %s', (path, role) => {
    expect(classifyFile(path)).toBe(role);
  });
});

const file = (path: string, additions = 1, deletions = 0) => ({ path, additions, deletions });

describe('buildSmartDiff', () => {
  it('returns non-empty groups in role order and keeps input order inside a group', () => {
    const d = buildSmartDiff(
      [
        file('README.md'),
        file('src/b.ts'),
        file('pnpm-lock.yaml'),
        file('src/a.test.ts'),
        file('src/a.ts'),
        file('vitest.config.ts'),
      ],
      [],
    );
    expect(d.groups.map((g) => g.role)).toEqual(SMART_DIFF_ROLE_ORDER);
    expect(d.groups[0]!.files.map((f) => f.path)).toEqual(['src/b.ts', 'src/a.ts']);
  });

  it('drops empty groups', () => {
    const d = buildSmartDiff([file('docs/x.md'), file('src/a.ts')], []);
    expect(d.groups.map((g) => g.role)).toEqual(['core', 'docs']);
  });

  it('gives sorted unique finding lines per exact path and ignores unknown files', () => {
    const d = buildSmartDiff(
      [file('src/a.ts'), file('src/ab.ts')],
      [
        { file: 'src/a.ts', startLine: 40 },
        { file: 'src/a.ts', startLine: 7 },
        { file: 'src/a.ts', startLine: 40 },
        { file: 'other/x.ts', startLine: 1 },
      ],
    );
    const [a, ab] = d.groups[0]!.files;
    expect(a!.finding_lines).toEqual([7, 40]);
    expect(ab!.finding_lines).toEqual([]);
    expect(d.groups.flatMap((g) => g.files).map((f) => f.path)).not.toContain('other/x.ts');
  });

  it('sums additions + deletions into a minimal split suggestion, with no pseudocode summary', () => {
    const d = buildSmartDiff([file('src/a.ts', 10, 2), file('yarn.lock', 300, 100)], []);
    expect(d.split_suggestion).toEqual({ too_big: false, total_lines: 412, proposed_splits: [] });
    expect(d.groups[0]!.files[0]).not.toHaveProperty('pseudocode_summary');
    expect(d.groups[0]!.files[0]).toMatchObject({ additions: 10, deletions: 2 });
  });

  it('returns no groups for a PR without files', () => {
    expect(buildSmartDiff([], [])).toEqual({
      groups: [],
      split_suggestion: { too_big: false, total_lines: 0, proposed_splits: [] },
    });
  });
});

const row = (over: Partial<FindingLocationRow> & Pick<FindingLocationRow, 'reviewId'>): FindingLocationRow => ({
  agentId: 'agent-a',
  reviewCreatedAt: new Date('2026-12-01T10:00:00Z'),
  file: 'src/a.ts',
  startLine: 1,
  dismissed: false,
  ...over,
});

describe('selectFindingLocations (Rule L)', () => {
  it('counts only the newest review of one agent', () => {
    const out = selectFindingLocations([
      row({ reviewId: 'old', reviewCreatedAt: new Date('2026-12-01T09:00:00Z'), startLine: 5 }),
      row({ reviewId: 'new', reviewCreatedAt: new Date('2026-12-01T11:00:00Z'), startLine: 9 }),
    ]);
    expect(out).toEqual([{ file: 'src/a.ts', startLine: 9 }]);
  });

  it('lets a newest review without findings hide the older review of that agent', () => {
    const out = selectFindingLocations([
      row({ reviewId: 'old', reviewCreatedAt: new Date('2026-12-01T09:00:00Z'), startLine: 5 }),
      row({ reviewId: 'new', reviewCreatedAt: new Date('2026-12-01T11:00:00Z'), file: null, startLine: null }),
    ]);
    expect(out).toEqual([]);
  });

  it('counts the latest review of each of two agents', () => {
    const out = selectFindingLocations([
      row({ reviewId: 'a1', agentId: 'agent-a', startLine: 3 }),
      row({ reviewId: 'b1', agentId: 'agent-b', startLine: 4 }),
    ]);
    expect(out).toEqual([
      { file: 'src/a.ts', startLine: 3 },
      { file: 'src/a.ts', startLine: 4 },
    ]);
  });

  it('counts every review without an agent on its own', () => {
    const out = selectFindingLocations([
      row({ reviewId: 'n1', agentId: null, reviewCreatedAt: new Date('2026-12-01T09:00:00Z'), startLine: 1 }),
      row({ reviewId: 'n2', agentId: null, reviewCreatedAt: new Date('2026-12-01T11:00:00Z'), startLine: 2 }),
    ]);
    expect(out.map((l) => l.startLine).sort()).toEqual([1, 2]);
  });

  it('excludes dismissed findings', () => {
    const out = selectFindingLocations([
      row({ reviewId: 'r', startLine: 1, dismissed: true }),
      row({ reviewId: 'r', startLine: 2 }),
    ]);
    expect(out).toEqual([{ file: 'src/a.ts', startLine: 2 }]);
  });
});
