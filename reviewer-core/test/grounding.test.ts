import { describe, it, expect } from 'vitest';
import type { Finding, UnifiedDiff } from '@devdigest/shared';
import { groundFindings, MAX_FINDING_SPAN, TRUSTED_FULL_FILE_KINDS } from '../src/index.js';

const diff = {
  files: [
    {
      path: 'src/a.ts',
      hunks: [{ newStart: 10, newLines: 3, newLineNumbers: [10, 11, 12] }],
    },
  ],
} as unknown as UnifiedDiff;

function finding(over: Partial<Finding>): Finding {
  return {
    id: 'f',
    severity: 'WARNING',
    category: 'bug',
    title: 't',
    file: 'src/a.ts',
    start_line: 11,
    end_line: 11,
    rationale: 'r',
    confidence: 0.9,
    kind: 'finding',
    ...over,
  } as Finding;
}

describe('groundFindings', () => {
  it('keeps a finding whose range intersects a hunk and drops one that does not', () => {
    const res = groundFindings(
      [finding({ id: 'in' }), finding({ id: 'out', start_line: 50, end_line: 50 })],
      diff,
    );
    expect(res.kept.map((f) => f.id)).toEqual(['in']);
    expect(res.dropped.map((d) => d.finding.id)).toEqual(['out']);
  });

  it.each([...TRUSTED_FULL_FILE_KINDS])(
    'a model-set kind "%s" does not skip the line check by default',
    (kind) => {
      const res = groundFindings(
        [finding({ kind: kind as Finding['kind'], start_line: 900, end_line: 900 })],
        diff,
      );
      expect(res.kept).toEqual([]);
      expect(res.dropped[0]!.reason).toMatch(/do not intersect/);
    },
  );

  it('a full-file kind is exempt only when the caller passes it explicitly', () => {
    const hook = finding({ kind: 'hook', start_line: 900, end_line: 900 });
    const res = groundFindings([hook], diff, { fullFileKinds: TRUSTED_FULL_FILE_KINDS });
    expect(res.kept).toEqual([hook]);
  });

  it('still requires the file to be in the diff for exempt kinds', () => {
    const res = groundFindings([finding({ kind: 'hook', file: 'other.ts' })], diff, {
      fullFileKinds: TRUSTED_FULL_FILE_KINDS,
    });
    expect(res.dropped[0]!.reason).toMatch(/not present in diff/);
  });

  it('drops a huge range quickly instead of scanning it', () => {
    const started = performance.now();
    const res = groundFindings([finding({ start_line: 1, end_line: 200_000_000 })], diff);
    expect(performance.now() - started).toBeLessThan(100);
    expect(res.kept).toEqual([]);
    expect(res.dropped[0]!.reason).toMatch(/not a valid citation/);
  });

  it('keeps a range up to the span limit and accepts reversed bounds', () => {
    const wide = finding({ start_line: 1, end_line: MAX_FINDING_SPAN });
    const reversed = finding({ start_line: 12, end_line: 9 });
    const res = groundFindings([wide, reversed], diff);
    expect(res.kept).toEqual([wide, reversed]);
  });

  it('drops a range that starts below line 1', () => {
    const res = groundFindings([finding({ start_line: -5, end_line: 11 })], diff);
    expect(res.kept).toEqual([]);
  });
});
