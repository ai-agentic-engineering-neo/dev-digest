import { describe, it, expect } from 'vitest';
import { buildSmartDiff, classifyFile } from '../src/index.js';

const cases: Array<[string, string[]]> = [
  [
    'boilerplate',
    [
      'yarn.lock',
      'a/b/Cargo.lock',
      'pnpm-lock.yaml',
      'client/package-lock.json',
      'dist/main.js',
      'pkg/build/out.js',
      'src/__snapshots__/a.txt',
      'src/a.snap',
      'src/schema.generated.ts',
      'public/app.min.js',
    ],
  ],
  [
    'tests',
    [
      'src/a.test.ts',
      'src/a.test.tsx',
      'server/test/a.it.test.ts',
      'src/a.spec.ts',
      'test/helper.ts',
      'x/tests/y.ts',
      'src/__tests__/z.ts',
      'e2e/flow.ts',
    ],
  ],
  [
    'wiring',
    [
      'src/index.ts',
      'lib/index.js',
      'vite.config.ts',
      'tsconfig.json',
      'tsconfig.build.json',
      '.eslintrc.cjs',
      '.env.example',
      'docker-compose.yml',
      'docker-compose.dev.yml',
      '.github/workflows/ci.yml',
      '.claude/settings.json',
    ],
  ],
  ['docs', ['src/notes.md', 'docs/design.txt', 'README', 'README.rst', 'CHANGELOG', 'LICENSE']],
  ['core', ['src/app.ts', 'server/src/db/client.ts', 'Makefile', 'src/indexer.tsx', 'LICENSE-ish/x.ts', 'src/config.ts']],
];

describe('classifyFile (AD4 rules)', () => {
  for (const [role, paths] of cases) {
    for (const p of paths) {
      it(`${p} -> ${role}`, () => {
        expect(classifyFile(p)).toBe(role);
      });
    }
  }

  it('pinned conflict cases', () => {
    expect(classifyFile('tests/__snapshots__/x.snap')).toBe('boilerplate');
    expect(classifyFile('.claude/skills/security/SKILL.md')).toBe('wiring');
    expect(classifyFile('e2e/README.md')).toBe('tests');
  });

  it('first match wins: boilerplate > tests > wiring > docs', () => {
    expect(classifyFile('dist/a.test.ts')).toBe('boilerplate');
    expect(classifyFile('test/index.ts')).toBe('tests');
    expect(classifyFile('src/index.ts')).toBe('wiring');
    expect(classifyFile('.github/README.md')).toBe('wiring');
    expect(classifyFile('docs/a.config.json')).toBe('wiring');
  });

  it('normalises backslashes and leading ./', () => {
    expect(classifyFile('./test/a.ts')).toBe('tests');
    expect(classifyFile('././test/a.ts')).toBe('tests');
    expect(classifyFile('test\\a.ts')).toBe('tests');
  });

  it('handles unicode, no-extension and empty paths', () => {
    expect(classifyFile('src/ключ/файл.ts')).toBe('core');
    expect(classifyFile('docs/файл')).toBe('docs');
    expect(classifyFile('Dockerfile')).toBe('core');
    expect(classifyFile('')).toBe('core');
  });

  it('caps long paths and stays fast', () => {
    const long = `${'a/'.repeat(5000)}x.ts`;
    expect(classifyFile(long)).toBe('core');
    // the marker beyond the cap is ignored
    expect(classifyFile(`${'a'.repeat(1100)}/test/x.ts`)).toBe('core');
    const t = Date.now();
    classifyFile('a'.repeat(100_000) + '.generated.');
    expect(Date.now() - t).toBeLessThan(200);
  });

  it('is deterministic', () => {
    expect(classifyFile('src/a.test.ts')).toBe(classifyFile('src/a.test.ts'));
  });
});

describe('buildSmartDiff', () => {
  it('returns all five groups in display order, even for no files', () => {
    const sd = buildSmartDiff([]);
    expect(sd.groups.map((g) => g.role)).toEqual(['core', 'tests', 'wiring', 'docs', 'boilerplate']);
    expect(sd.groups.every((g) => g.files.length === 0)).toBe(true);
    expect(sd.split_suggestion).toEqual({ too_big: false, total_lines: 0, proposed_splits: [] });
    expect(sd.head_sha).toBeNull();
  });

  it('groups files, orders by churn desc then path asc, sums total_lines', () => {
    const sd = buildSmartDiff(
      [
        { path: 'src/b.ts', additions: 1, deletions: 1 },
        { path: 'src/a.ts', additions: 1, deletions: 1 },
        { path: 'src/big.ts', additions: 10, deletions: 5 },
        { path: 'src/a.test.ts', additions: 3, deletions: 0 },
        { path: 'yarn.lock', additions: 100, deletions: 0 },
        { path: 'README.md', additions: 2, deletions: 2 },
        { path: 'src/index.ts', additions: 1, deletions: 0 },
      ],
      { headSha: 'abc' },
    );
    const by = Object.fromEntries(sd.groups.map((g) => [g.role, g.files.map((f) => f.path)]));
    expect(by.core).toEqual(['src/big.ts', 'src/a.ts', 'src/b.ts']);
    expect(by.tests).toEqual(['src/a.test.ts']);
    expect(by.wiring).toEqual(['src/index.ts']);
    expect(by.docs).toEqual(['README.md']);
    expect(by.boilerplate).toEqual(['yarn.lock']);
    expect(sd.split_suggestion.total_lines).toBe(2 + 2 + 15 + 3 + 100 + 4 + 1);
    expect(sd.head_sha).toBe('abc');
  });

  it('puts every file in exactly one group and fills finding_lines', () => {
    const files = ['a.ts', 'b.test.ts', 'c.md', 'd.lock', 'index.ts'].map((path) => ({
      path,
      additions: 1,
      deletions: 0,
    }));
    const sd = buildSmartDiff(files, { findingLines: new Map([['a.ts', [3, 9]]]) });
    expect(sd.groups.flatMap((g) => g.files).length).toBe(files.length);
    expect(sd.groups[0]!.files[0]!.finding_lines).toEqual([3, 9]);
    expect(sd.groups[1]!.files[0]!.finding_lines).toEqual([]);
  });
});
