/**
 * Smart Diff domain helpers (OA-T1: pure unit, no mocks): the path → role table
 * for every classifier pattern, and the fixed-order grouping of `buildSmartDiff`.
 */
import { describe, it, expect } from 'vitest';
import { SmartDiff, SmartDiffResponse, SmartDiffRole, type SmartDiffRole as Role } from '@devdigest/shared';
import { ROLE_ORDER } from '../src/modules/smart-diff/constants.js';
import { buildSmartDiff, classifyFile } from '../src/modules/smart-diff/helpers.js';
import type { FindingAnchor } from '../src/modules/smart-diff/types.js';

const CASES: [path: string, role: Role][] = [
  // boilerplate: every pattern
  ['yarn.lock', 'boilerplate'],
  ['Cargo.lock', 'boilerplate'],
  ['server/pnpm-lock.yaml', 'boilerplate'],
  ['client/package-lock.json', 'boilerplate'],
  ['dist/index.js', 'boilerplate'],
  ['build/out.css', 'boilerplate'],
  ['src/__snapshots__/a.txt', 'boilerplate'],
  ['src/a.snap', 'boilerplate'],
  ['src/api.generated.ts', 'boilerplate'],
  ['public/app.min.js', 'boilerplate'],
  // tests: every pattern
  ['src/a.test.ts', 'tests'],
  ['src/a.test.tsx', 'tests'],
  ['server/test/a.it.test.ts', 'tests'],
  ['src/a.spec.ts', 'tests'],
  ['server/test/helpers/pg.ts', 'tests'],
  ['pkg/tests/util.ts', 'tests'],
  ['src/__tests__/util.ts', 'tests'],
  ['e2e/flows/01.flow.json', 'tests'],
  // wiring: every pattern
  ['src/modules/index.ts', 'wiring'],
  ['lib/index.js', 'wiring'],
  ['vitest.config.ts', 'wiring'],
  ['client/tsconfig.json', 'wiring'],
  ['tsconfig.build.json', 'wiring'],
  ['.eslintrc.cjs', 'wiring'],
  ['server/.env.example', 'wiring'],
  ['docker-compose.dev.yml', 'wiring'],
  ['.github/workflows/ci.yml', 'wiring'],
  ['.claude/settings.json', 'wiring'],
  // docs: every pattern
  ['notes/design.md', 'docs'],
  ['docs/diagram.png', 'docs'],
  ['README', 'docs'],
  ['CHANGELOG.txt', 'docs'],
  ['LICENSE', 'docs'],
  // core fallback
  ['src/modules/pulls/service.ts', 'core'],
  ['client/src/app/page.tsx', 'core'],
  // path normalisation
  ['./src/a.test.ts', 'tests'],
  ['/yarn.lock', 'boilerplate'],
  ['src\\a.test.ts', 'tests'],
  // required edge cases (first match wins across roles)
  ['src/__tests__/__snapshots__/x.snap', 'boilerplate'],
  ['.claude/skills/security/SKILL.md', 'wiring'],
  ['e2e/README.md', 'tests'],
  ['pnpm-lock.yaml', 'boilerplate'],
];

describe('classifyFile', () => {
  it.each(CASES)('%s → %s', (path, role) => {
    expect(classifyFile(path)).toBe(role);
  });

  it('is case-sensitive and anchors root-only patterns', () => {
    expect(classifyFile('src/dist/a.ts')).toBe('core'); // dist/** is root-anchored
    expect(classifyFile('Readme.txt')).toBe('core');
  });
});

describe('ROLE_ORDER', () => {
  it('is core → tests → wiring → docs → boilerplate and covers every role', () => {
    expect([...ROLE_ORDER]).toEqual(['core', 'tests', 'wiring', 'docs', 'boilerplate']);
    expect([...ROLE_ORDER].sort()).toEqual([...SmartDiffRole.options].sort());
  });
});

const file = (path: string, additions = 1, deletions = 0) => ({ path, additions, deletions });
const anchor = (f: string, start_line: number, dismissed = false): FindingAnchor => ({ file: f, start_line, dismissed });

describe('buildSmartDiff', () => {
  it('returns all five groups in fixed order (empty ones too) with files in GitHub order', () => {
    const out = buildSmartDiff(
      [file('README.md'), file('src/b.ts'), file('pnpm-lock.yaml'), file('src/a.ts'), file('src/a.test.ts')],
      [],
    );
    expect(out.groups.map((g) => g.role)).toEqual(['core', 'tests', 'wiring', 'docs', 'boilerplate']);
    expect(out.groups.map((g) => g.files.map((f) => f.path))).toEqual([
      ['src/b.ts', 'src/a.ts'],
      ['src/a.test.ts'],
      [],
      ['README.md'],
      ['pnpm-lock.yaml'],
    ]);
    const empty = buildSmartDiff([], []);
    expect(empty.groups).toHaveLength(5);
    expect(empty.groups.every((g) => g.files.length === 0)).toBe(true);
  });

  it('finding_lines are sorted, unique and exclude dismissed findings (accepted ones count)', () => {
    const out = buildSmartDiff(
      [file('src/a.ts'), file('src/b.ts')],
      [
        anchor('src/a.ts', 30),
        anchor('src/a.ts', 5),
        anchor('src/a.ts', 30), // duplicate line (two findings / two reviews)
        anchor('src/a.ts', 12, true), // dismissed → excluded
        anchor('src/b.ts', 7, true), // only dismissed → empty
        anchor('src/other.ts', 1), // not a PR file → ignored
      ],
    );
    const core = out.groups[0]!.files;
    expect(core.find((f) => f.path === 'src/a.ts')!.finding_lines).toEqual([5, 30]);
    expect(core.find((f) => f.path === 'src/b.ts')!.finding_lines).toEqual([]);
  });

  it('total_lines is Σ(additions + deletions); no split suggestion; parses as the contract', () => {
    const out = buildSmartDiff([file('a.ts', 10, 2), file('b.test.ts', 3, 5), file('yarn.lock', 100, 0)], [anchor('a.ts', 1)]);
    expect(out.split_suggestion).toEqual({ too_big: false, total_lines: 120, proposed_splits: [] });
    expect(SmartDiff.parse(out)).toEqual(out);
    expect(SmartDiffResponse.parse(out)).toBeTruthy();
  });
});
