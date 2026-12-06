/**
 * M5 project context — pure reader rules (server AC-2..6, AC-9, AC-13).
 * TDD: fails until S7 creates modules/project-context/domain.ts.
 */
import { describe, it, expect } from 'vitest';
import {
  globToRegExp,
  matchesAnyGlob,
  isMarkdownPath,
  isInExcludedDir,
  docTypeFor,
  titleFrom,
  estimateTokens,
  selectDocuments,
  isSafeContextPath,
  firstInvalidContextPath,
  dedupePaths,
} from '../src/modules/project-context/domain.js';

const DEFAULT_GLOBS = ['**/{specs,docs,insights}/**/*.md', '**/INSIGHTS.md'];

describe('globToRegExp', () => {
  const re = globToRegExp('**/{specs,docs,insights}/**/*.md');

  it.each(['docs/a.md', 'docs/x/y/b.md', '.devdigest/specs/b.md', 'pkg/docs/a.md'])('matches %s', (p) => {
    expect(re.test(p)).toBe(true);
  });

  it.each(['src/a.md', 'docs/a.txt', 'docsx/a.md'])('does not match %s', (p) => {
    expect(re.test(p)).toBe(false);
  });

  it('escapes regex metacharacters and supports ? and *', () => {
    expect(globToRegExp('notes/a?.md').test('notes/ab.md')).toBe(true);
    expect(globToRegExp('notes/a?.md').test('notes/a/.md')).toBe(false);
    expect(globToRegExp('notes/*.md').test('notes/x.md')).toBe(true);
    expect(globToRegExp('notes/*.md').test('notes/x/y.md')).toBe(false);
    expect(globToRegExp('a.b/*.md').test('aXb/c.md')).toBe(false);
  });
});

describe('matchesAnyGlob', () => {
  it('lists the default roots and nothing else', () => {
    for (const p of ['docs/a.md', '.devdigest/specs/b.md', 'server/INSIGHTS.md']) {
      expect(matchesAnyGlob(p, DEFAULT_GLOBS)).toBe(true);
    }
    expect(matchesAnyGlob('src/a.md', DEFAULT_GLOBS)).toBe(false);
  });

  it('honours a custom glob only', () => {
    expect(matchesAnyGlob('notes/a/b.md', ['notes/**/*.md'])).toBe(true);
    expect(matchesAnyGlob('docs/a.md', ['notes/**/*.md'])).toBe(false);
  });
});

describe('isMarkdownPath', () => {
  it('accepts only .md', () => {
    expect(isMarkdownPath('docs/c.md')).toBe(true);
    expect(isMarkdownPath('docs/a.txt')).toBe(false);
    expect(isMarkdownPath('docs/b.mdx')).toBe(false);
  });
});

describe('isInExcludedDir', () => {
  it.each(['node_modules/x/docs/a.md', 'pkg/vendor/specs/b.md', 'a/.git/docs/c.md'])('excludes %s', (p) => {
    expect(isInExcludedDir(p)).toBe(true);
  });
  it('keeps ordinary paths', () => {
    expect(isInExcludedDir('docs/a.md')).toBe(false);
    expect(isInExcludedDir('docs/vendors.md')).toBe(false);
  });
});

describe('docTypeFor', () => {
  it.each([
    ['server/INSIGHTS.md', 'insight'],
    ['docs/specs/a.md', 'spec'],
    ['specs/docs/b.md', 'doc'],
    ['x/insights/c.md', 'insight'],
    ['notes/d.md', 'doc'],
  ])('%s -> %s', (p, type) => {
    expect(docTypeFor(p)).toBe(type);
  });
});

describe('titleFrom', () => {
  it('uses the first level-1 heading', () => {
    expect(titleFrom('intro\n## Sub\n# The Title \nbody', 'docs/a.md')).toBe('The Title');
  });
  it('falls back to the file name', () => {
    expect(titleFrom('no heading\n## only h2', 'docs/x/a.md')).toBe('a.md');
  });
});

describe('estimateTokens', () => {
  it('is ceil(bytes / 4)', () => {
    expect(estimateTokens(0)).toBe(0);
    expect(estimateTokens(1)).toBe(1);
    expect(estimateTokens(400)).toBe(100);
    expect(estimateTokens(401)).toBe(101);
  });
});

describe('selectDocuments', () => {
  it('keeps matching markdown, drops excluded dirs and oversize files, sorts by path', () => {
    const { files, truncated } = selectDocuments(
      [
        { path: 'docs/b.md', size: 10 },
        { path: 'docs/a.md', size: 10 },
        { path: 'docs/a.txt', size: 10 },
        { path: 'node_modules/x/docs/a.md', size: 10 },
        { path: 'docs/big.md', size: 2 * 1024 * 1024 + 1 },
        { path: 'src/a.md', size: 10 },
      ],
      DEFAULT_GLOBS,
    );
    expect(files.map((f) => f.path)).toEqual(['docs/a.md', 'docs/b.md']);
    expect(truncated).toBe(false);
  });

  it('caps at 1000 by path and flags truncation', () => {
    const all = Array.from({ length: 1001 }, (_, i) => ({
      path: `docs/f${String(i).padStart(4, '0')}.md`,
      size: 1,
    }));
    const { files, truncated } = selectDocuments(all.reverse(), DEFAULT_GLOBS);
    expect(files).toHaveLength(1000);
    expect(files[0]?.path).toBe('docs/f0000.md');
    expect(files[999]?.path).toBe('docs/f0999.md');
    expect(truncated).toBe(true);
  });
});

describe('isSafeContextPath', () => {
  it.each(['docs/a.md', 'a.md'])('accepts %s', (p) => {
    expect(isSafeContextPath(p)).toBe(true);
  });
  it.each(['', '/etc/passwd', '\\win\\a.md', 'C:/a.md', '../a.md', 'docs/../../a.md', 'docs/a\0.md'])(
    'rejects %j',
    (p) => {
      expect(isSafeContextPath(p)).toBe(false);
    },
  );
});

describe('firstInvalidContextPath', () => {
  const listed = new Set(['docs/a.md', 'docs/b.md']);
  it('returns null when every path is listed and safe', () => {
    expect(firstInvalidContextPath(['docs/a.md', 'docs/b.md'], listed)).toBeNull();
  });
  it('returns the first unlisted path', () => {
    expect(firstInvalidContextPath(['docs/a.md', 'other/x.md', '../y'], listed)).toBe('other/x.md');
  });
  it('returns an unsafe path', () => {
    expect(firstInvalidContextPath(['../../etc/passwd'], listed)).toBe('../../etc/passwd');
  });
});

describe('dedupePaths', () => {
  it('keeps the first occurrence', () => {
    expect(dedupePaths(['b', 'a', 'b', 'c', 'a'])).toEqual(['b', 'a', 'c']);
  });
});
