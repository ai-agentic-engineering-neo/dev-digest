import { describe, it, expect } from 'vitest';
import type { EvalExpectation } from '@devdigest/shared';
import { classifyImport, parseImportFiles, toCaseFile, type CaseCheck } from '../src/modules/eval/case-file.js';
import { inspectCase } from '../src/modules/eval/helpers.js';

const DIFF =
  'diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,2 +1,3 @@\n const a = 1;\n+doThing();\n const b = 2;';
const EXP: EvalExpectation[] = [{ kind: 'must_find', file: 'src/a.ts', start_line: 2, end_line: 2 }];
const file = (over: Record<string, unknown> = {}) => ({
  schema_version: 1,
  name: 'c1',
  pr_meta: { title: 'T', description: null },
  diff: DIFF,
  expectations: EXP,
  ...over,
});
const asFile = (content: unknown, name = 'x.case.json') => ({ name, content: JSON.stringify(content) });
const validate = (diff: string, e: EvalExpectation[]): CaseCheck => {
  const c = inspectCase(diff, e);
  return c.ok ? c : { ok: false, field: c.field, message: c.message };
};
const rejectOf = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as { details?: { reason?: string }; statusCode?: number });
  }
  return undefined;
};

describe('parseImportFiles', () => {
  it('accepts one object or an array per file', () => {
    // Both shapes yield one entry per case, in order, with the file name and index.
    const { entries } = parseImportFiles([asFile(file()), asFile([file({ name: 'a' }), file({ name: 'b' })], 'y.json')]);
    expect(entries.map((e) => [e.file, e.index])).toEqual([['x.case.json', 0], ['y.json', 0], ['y.json', 1]]);
  });

  it('rejects invalid JSON with 422 invalid_json', () => {
    // Not JSON at all.
    const err = rejectOf(() => parseImportFiles([{ name: 'bad.json', content: '{nope' }]));
    expect([err?.statusCode, err?.details?.reason]).toEqual([422, 'invalid_json']);
  });

  it('rejects an unknown schema version', () => {
    // schema_version 2 is not understood.
    const err = rejectOf(() => parseImportFiles([asFile(file({ schema_version: 2 }))]));
    expect(err?.details?.reason).toBe('unknown_schema_version');
  });

  it('rejects more than 1 MB of content with too_large', () => {
    // The cap counts decoded bytes of all files together.
    const err = rejectOf(() => parseImportFiles([{ name: 'big.json', content: ' '.repeat(1_000_001) }]));
    expect(err?.details?.reason).toBe('too_large');
  });

  it('rejects more than 50 cases with too_many_cases', () => {
    // 51 objects in one array.
    const many = Array.from({ length: 51 }, (_, i) => file({ name: `c${i}` }));
    const err = rejectOf(() => parseImportFiles([asFile(many)]));
    expect(err?.details?.reason).toBe('too_many_cases');
  });
});

describe('classifyImport', () => {
  const classify = (raws: unknown[], existing = new Map()) =>
    classifyImport(parseImportFiles([asFile(raws)]).entries, existing, validate);

  it('marks a new case new', () => {
    // No stored case of that name.
    expect(classify([file()])[0]?.item).toMatchObject({ name: 'c1', status: 'new', field: null });
  });

  it('marks an identical stored case same, ignoring practices, threshold and notes', () => {
    // Evals-only fields and notes never decide same vs changed.
    const existing = new Map([['c1', { prMeta: { title: 'T', description: null }, inputDiff: DIFF, expectations: EXP }]]);
    const res = classify([file({ practices: ['p'], threshold: 0.5, notes: 'n' })], existing);
    expect(res[0]?.item.status).toBe('same');
  });

  it('treats absent optional expectation fields as null', () => {
    // Stored severity null equals a file that omits severity.
    const stored = [{ ...EXP[0]!, severity: null, category: null, title: null }] as EvalExpectation[];
    const existing = new Map([['c1', { prMeta: { title: 'T', description: null }, inputDiff: DIFF, expectations: stored }]]);
    expect(classify([file()], existing)[0]?.item.status).toBe('same');
  });

  it('marks a differing case changed', () => {
    // A different PR title is a change.
    const existing = new Map([['c1', { prMeta: { title: 'Other', description: null }, inputDiff: DIFF, expectations: EXP }]]);
    expect(classify([file()], existing)[0]?.item.status).toBe('changed');
  });

  it('marks a schema problem invalid with its field path', () => {
    // An empty name fails the contract at `name`.
    const item = classify([file({ name: '' })])[0]?.item;
    expect([item?.status, item?.field]).toEqual(['invalid', 'name']);
  });

  it('marks an expectation outside the diff invalid', () => {
    // Lines 50-51 touch no new-side line.
    const item = classify([file({ expectations: [{ ...EXP[0], start_line: 50, end_line: 51 }] })])[0]?.item;
    expect([item?.status, item?.field]).toEqual(['invalid', 'expectations[0].start_line']);
  });

  it('marks the second case with a repeated name invalid', () => {
    // Names must be unique inside one import.
    const items = classify([file(), file()]).map((c) => c.item);
    expect(items.map((i) => i.status)).toEqual(['new', 'invalid']);
    expect(items[1]?.reason).toBe('duplicate name in import');
  });

  it('round-trips an export as all same', () => {
    // Export never writes practices/threshold, and importing it back changes nothing.
    const stored = { name: 'c1', prMeta: { title: 'T', description: null }, inputDiff: DIFF, expectations: EXP, notes: null };
    const exported = toCaseFile(stored);
    expect(exported).not.toHaveProperty('practices');
    expect(exported).not.toHaveProperty('threshold');
    const existing = new Map([['c1', stored]]);
    const res = classifyImport(parseImportFiles([asFile([exported])]).entries, existing, validate);
    expect(res.map((c) => c.item.status)).toEqual(['same']);
  });
});
