import { describe, it, expect } from 'vitest';
import { SmartDiff, type ReviewRecord, type SmartDiffRole } from '@devdigest/shared';
import { buildSmartDiff, classifyFile, latestReviewPerAgent } from '../src/modules/smart-diff/domain.js';

/** Classifier table. Rows marked "disputed" are the cases the rule order must settle. */
const TABLE: [string, SmartDiffRole][] = [
  // boilerplate
  ['pnpm-lock.yaml', 'boilerplate'],
  ['server/pnpm-lock.yaml', 'boilerplate'],
  ['e2e/package-lock.json', 'boilerplate'], // lock beats e2e/**
  ['yarn.lock', 'boilerplate'],
  ['Cargo.lock', 'boilerplate'],
  ['dist/index.js', 'boilerplate'],
  ['build/app.js', 'boilerplate'],
  ['src/__snapshots__/Card.test.tsx.snap', 'boilerplate'],
  ['__tests__/__snapshots__/x.snap', 'boilerplate'], // disputed
  ['src/api/schema.generated.ts', 'boilerplate'],
  ['public/vendor/chart.min.js', 'boilerplate'],
  // tests
  ['server/test/reviews.it.test.ts', 'tests'],
  ['client/src/components/x/Button.test.tsx', 'tests'],
  ['src/foo.spec.ts', 'tests'],
  ['server/test/helpers/pg.ts', 'tests'],
  ['tests/fixtures/data.json', 'tests'],
  ['src/__tests__/util.ts', 'tests'],
  ['e2e/specs/05-pr-diff.flow.json', 'tests'],
  ['e2e/README.md', 'tests'], // disputed
  ['a.test.ts', 'tests'],
  ['test/a.ts', 'tests'], // root-level directory segment
  // wiring
  ['server/src/modules/smart-diff/index.ts', 'wiring'],
  ['src/index.js', 'wiring'],
  ['client/next.config.mjs', 'wiring'],
  ['server/vitest.config.ts', 'wiring'],
  ['server/tsconfig.test.json', 'wiring'],
  ['.eslintrc.cjs', 'wiring'],
  ['server/.env.example', 'wiring'],
  ['docker-compose.yml', 'wiring'],
  ['.github/workflows/client.yml', 'wiring'],
  ['.claude/skills/security/SKILL.md', 'wiring'], // disputed
  // docs
  ['README.md', 'docs'],
  ['docs/architecture.md', 'docs'],
  ['docs/plans/diagram.png', 'docs'],
  ['CHANGELOG', 'docs'],
  ['LICENSE', 'docs'],
  ['server/specs/M3-smart-diff.md', 'docs'],
  // core
  ['server/src/modules/reviews/service.ts', 'core'],
  ['client/src/app/page.tsx', 'core'],
  ['server/package.json', 'core'],
  ['src/config.ts', 'core'], // *.config.* needs .config. in the basename
  ['src/latest.ts', 'core'], // "test" inside a word
  ['src/latest/a.ts', 'core'],
  ['src/test', 'core'], // a FILE named test is a basename, not a directory segment
  ['src/build/pipeline.ts', 'core'], // build/**, docs/**, dist/** are root-anchored
  ['src/docs/tooltip.ts', 'core'],
  ['packages/x/dist/a.js', 'core'],
];

describe('classifyFile', () => {
  it.each(TABLE)('%s → %s', (path, role) => {
    expect(classifyFile(path)).toBe(role);
  });
});

const file = (path: string, additions = 1, deletions = 0) => ({ path, additions, deletions });

describe('buildSmartDiff', () => {
  it('returns five groups in display order, empty ones included, and parses with SmartDiff', () => {
    const out = buildSmartDiff([file('src/a.ts', 3, 1)], []);
    expect(out.groups.map((g) => g.role)).toEqual(['core', 'tests', 'wiring', 'docs', 'boilerplate']);
    expect(out.groups.map((g) => g.files.length)).toEqual([1, 0, 0, 0, 0]);
    expect(out.split_suggestion).toEqual({ too_big: false, total_lines: 4, proposed_splits: [] });
    expect(() => SmartDiff.parse(out)).not.toThrow();
    expect(out.groups[0]!.files[0]).not.toHaveProperty('pseudocode_summary');
  });

  it('sorts files by path inside a group', () => {
    const out = buildSmartDiff([file('src/b.ts'), file('src/a.ts'), file('lib/z.ts')], []);
    expect(out.groups[0]!.files.map((f) => f.path)).toEqual(['lib/z.ts', 'src/a.ts', 'src/b.ts']);
  });

  it('finding_lines are unique and ascending; findings on unknown files are dropped', () => {
    const out = buildSmartDiff(
      [file('src/a.ts'), file('src/b.ts')],
      [
        { file: 'src/a.ts', start_line: 9 },
        { file: 'src/a.ts', start_line: 2 },
        { file: 'src/a.ts', start_line: 9 },
        { file: 'gone.ts', start_line: 1 },
      ],
    );
    const [a, b] = out.groups[0]!.files;
    expect(a!.finding_lines).toEqual([2, 9]);
    expect(b!.finding_lines).toEqual([]);
    expect(JSON.stringify(out)).not.toContain('gone.ts');
  });

  it('empty file list gives five empty groups and 0 lines', () => {
    const out = buildSmartDiff([], []);
    expect(out.groups.every((g) => g.files.length === 0)).toBe(true);
    expect(out.split_suggestion.total_lines).toBe(0);
  });
});

describe('latestReviewPerAgent', () => {
  const rv = (id: string, agent: string | null, kind: 'review' | 'summary' = 'review'): ReviewRecord => ({
    id,
    pr_id: 'p',
    agent_id: agent,
    run_id: null,
    kind,
    verdict: null,
    summary: null,
    score: null,
    model: null,
    created_at: '2026-01-01T00:00:00Z',
    findings: [],
  });

  it('keeps the newest review of each agent (input is newest first)', () => {
    const out = latestReviewPerAgent([rv('a2', 'A'), rv('b1', 'B'), rv('a1', 'A')]);
    expect(out.map((r) => r.id)).toEqual(['a2', 'b1']);
  });

  it('ignores summary reviews', () => {
    expect(latestReviewPerAgent([rv('s', 'A', 'summary'), rv('r', 'A')]).map((r) => r.id)).toEqual(['r']);
  });

  it('two reviews without an agent share one key', () => {
    expect(latestReviewPerAgent([rv('n2', null), rv('n1', null)]).map((r) => r.id)).toEqual(['n2']);
  });

  it('does not filter accepted or dismissed findings', () => {
    const fd = (id: string, start_line: number, state: object) => ({
      id,
      severity: 'WARNING' as const,
      category: 'bug' as const,
      title: id,
      file: 'src/a.ts',
      start_line,
      end_line: start_line,
      rationale: 'r',
      confidence: 0.9,
      review_id: 'r1',
      accepted_at: null as string | null,
      dismissed_at: null as string | null,
      ...state,
    });
    const review = {
      ...rv('r1', 'A'),
      findings: [
        fd('acc', 3, { accepted_at: '2026-01-02T00:00:00Z' }),
        fd('dis', 7, { dismissed_at: '2026-01-02T00:00:00Z' }),
      ],
    };
    const [kept] = latestReviewPerAgent([review]);
    expect(kept!.findings.map((f) => f.id)).toEqual(['acc', 'dis']);
    const out = buildSmartDiff([file('src/a.ts')], kept!.findings);
    expect(out.groups[0]!.files[0]!.finding_lines).toEqual([3, 7]);
  });
});
