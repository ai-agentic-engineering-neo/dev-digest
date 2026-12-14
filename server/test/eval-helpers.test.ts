import { describe, it, expect } from 'vitest';
import type { EvalExpectation } from '@devdigest/shared';
import { parseUnifiedDiff } from '../src/adapters/git/diff-parser.js';
import {
  buildCaseResults,
  buildPreviewDiff,
  countChangedLines,
  defaultHostAgentId,
  evalTaskLine,
  formatFrozenSkills,
  suggestCaseName,
  validateCase,
} from '../src/modules/eval/helpers.js';

const PATCH = '@@ -10,3 +10,4 @@\n   port: 3000,\n+  stripeKey: "sk_live_xxx",\n   redisUrl: x,';
const DIFF = `diff --git a/src/config.ts b/src/config.ts\n--- a/src/config.ts\n+++ b/src/config.ts\n${PATCH}`;
const parsed = parseUnifiedDiff(DIFF);
const range = (file: string, s: number, e: number): EvalExpectation => ({ kind: 'must_find', file, start_line: s, end_line: e });

describe('validateCase (AC-17)', () => {
  it('accepts a range that touches a new-side line', () => {
    // Line 11 is the added line of the hunk.
    expect(validateCase({ input_diff: DIFF, expectations: [range('src/config.ts', 11, 11)] }, parsed)).toEqual({ ok: true });
  });

  it('rejects an empty or unparseable diff', () => {
    // Nothing to parse → the diff field is named.
    const r = validateCase({ input_diff: 'hello', expectations: [range('a', 1, 1)] }, parseUnifiedDiff('hello'));
    expect(r).toMatchObject({ ok: false, field: 'input_diff' });
  });

  it('rejects a file that is not in the diff', () => {
    // The expectation names another file.
    const r = validateCase({ input_diff: DIFF, expectations: [range('nope.ts', 11, 11)] }, parsed);
    expect(r).toMatchObject({ ok: false, field: 'expectations[0].file' });
  });

  it('rejects start_line below 1 and start_line above end_line', () => {
    // Both name the start_line field of the offending expectation.
    expect(validateCase({ input_diff: DIFF, expectations: [range('src/config.ts', 0, 3)] }, parsed)).toMatchObject({ ok: false, field: 'expectations[0].start_line' });
    expect(validateCase({ input_diff: DIFF, expectations: [range('src/config.ts', 12, 11)] }, parsed)).toMatchObject({ ok: false, field: 'expectations[0].start_line' });
  });

  it('rejects a range that touches no new-side line', () => {
    // Lines 100-105 are outside every hunk.
    expect(validateCase({ input_diff: DIFF, expectations: [range('src/config.ts', 100, 105)] }, parsed)).toMatchObject({ ok: false, field: 'expectations[0].start_line' });
  });

  it('rejects a case without expectations and accepts the whole-diff expectation', () => {
    // An empty list is invalid; "expect no findings" needs no file.
    expect(validateCase({ input_diff: DIFF, expectations: [] }, parsed)).toMatchObject({ ok: false, field: 'expectations' });
    expect(validateCase({ input_diff: DIFF, expectations: [{ kind: 'must_not_flag', scope: 'whole_diff' }] }, parsed)).toEqual({ ok: true });
  });
});

describe('countChangedLines (AC-11)', () => {
  it('sums additions and deletions over files', () => {
    // 1 addition, 0 deletions in the fixture.
    expect(countChangedLines(parsed)).toBe(1);
  });
});

describe('suggestCaseName', () => {
  it('slugifies the title and suffixes until unique', () => {
    // First free name wins: -2, then -3.
    expect(suggestCaseName('Hardcoded Stripe key!', [])).toBe('hardcoded-stripe-key');
    expect(suggestCaseName('Hardcoded Stripe key!', ['hardcoded-stripe-key'])).toBe('hardcoded-stripe-key-2');
    expect(suggestCaseName('Hardcoded Stripe key!', ['hardcoded-stripe-key', 'hardcoded-stripe-key-2'])).toBe('hardcoded-stripe-key-3');
  });
});

describe('buildPreviewDiff', () => {
  const files = [
    { path: 'src/config.ts', patch: PATCH },
    { path: 'src/other.ts', patch: PATCH },
    { path: 'img.png', patch: null },
  ];
  it('joins every patch for scope=pr and skips files without a patch', () => {
    // Two patched files; the binary one is left out.
    expect(buildPreviewDiff(files, 'pr', 'src/config.ts').paths).toEqual(['src/config.ts', 'src/other.ts']);
  });
  it('keeps only the finding file for scope=file', () => {
    // Trim to this file.
    expect(buildPreviewDiff(files, 'file', 'src/config.ts').paths).toEqual(['src/config.ts']);
  });
  it('produces a diff the parser understands', () => {
    // Round trip: parsing the joined diff yields the same file list.
    expect(parseUnifiedDiff(buildPreviewDiff(files, 'pr', 'x').diff).files.map((f) => f.path)).toEqual(['src/config.ts', 'src/other.ts']);
  });
});

describe('prompt helpers', () => {
  it('quotes the PR title in the task line', () => {
    // Title is data inside the trusted task line.
    expect(evalTaskLine('Add x')).toContain('"Add x"');
  });
  it('formats skills like the product review', () => {
    // Same ### Skill block layout.
    expect(formatFrozenSkills([{ name: 'n', description: 'd', body: 'b' }])).toEqual(['### Skill: n\nd\n\nb']);
  });
});

describe('buildCaseResults', () => {
  it('folds trials into per-case results in frozen case order and skips unexecuted cases', () => {
    // c1 passed 1/2 trials → failed; c2 never executed → absent.
    const res = buildCaseResults(
      [{ case_id: 'c1', name: 'one', expectations: [1] }, { case_id: 'c2', name: 'two', expectations: [] }],
      [
        { caseId: 'c1', trial: 1, status: 'passed', error: null, findings: [] },
        { caseId: 'c1', trial: 2, status: 'failed', error: null, findings: [] },
      ],
    );
    expect(res).toHaveLength(1);
    expect(res[0]).toMatchObject({ case_id: 'c1', status: 'failed', trials_passed: 1, trials_total: 2, expected_count: 1 });
  });
});

describe('defaultHostAgentId', () => {
  const agents = [
    { id: 'z', name: 'Zeta' },
    { id: 'a', name: 'Alpha' },
    { id: 'm', name: 'Mid' },
  ];

  it('picks the first linked agent alphabetically', () => {
    // Mid and Zeta are linked; Mid sorts first.
    expect(defaultHostAgentId(agents, new Set(['z', 'm']))).toBe('m');
  });

  it('falls back to the first agent alphabetically when none is linked', () => {
    // No links: Alpha wins.
    expect(defaultHostAgentId(agents, new Set())).toBe('a');
  });

  it('returns null without agents', () => {
    // Nothing to host the run.
    expect(defaultHostAgentId([], new Set())).toBeNull();
  });
});
