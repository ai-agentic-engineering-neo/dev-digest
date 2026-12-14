import { readdirSync, readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import type { EvalExpectation } from '@devdigest/shared';
import { classifyImport, parseImportFiles, type CaseCheck } from '../src/modules/eval/case-file.js';
import { inspectCase } from '../src/modules/eval/helpers.js';

const dir = new URL('../../evals/skills/test-skill/cases/', import.meta.url);

describe('committed test-skill case files', () => {
  const files = readdirSync(dir)
    .filter((n) => n.endsWith('.case.json'))
    .map((n) => ({ name: n, content: readFileSync(new URL(n, dir), 'utf8') }));

  it('are exactly nine files', () => {
    // The folder holds the four spec cases plus five added ones.
    expect(files).toHaveLength(9);
  });

  it('all import as new into an empty skill, none invalid', () => {
    // The app's own case rules (diff parse, expectation lines, size cap) accept every file.
    const validate = (diff: string, e: EvalExpectation[]): CaseCheck => {
      const c = inspectCase(diff, e);
      return c.ok ? c : { ok: false, field: c.field, message: c.message };
    };
    const items = classifyImport(parseImportFiles(files).entries, new Map(), validate).map((c) => c.item);
    expect(items.map((i) => i.status)).toEqual(Array(9).fill('new'));
  });
});
