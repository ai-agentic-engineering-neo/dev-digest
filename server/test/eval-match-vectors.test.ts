import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import type { EvalExpectation } from '@devdigest/shared';
import { scoreExecution } from '../src/modules/eval/scoring.js';

interface Vector {
  name: string;
  expectation: EvalExpectation;
  findings: { file: string; start_line: number; end_line: number }[];
  expected_match: boolean;
}

// Shared with evals/src/scoring/match.test.ts: both match functions must agree.
const vectors = JSON.parse(
  readFileSync(new URL('../../evals/src/scoring/match-vectors.json', import.meta.url), 'utf8'),
) as Vector[];

describe('server scoring against the shared match vectors', () => {
  it('has vectors to run', () => {
    // An empty file would make the table below vacuous.
    expect(vectors.length).toBeGreaterThan(0);
  });

  it.each(vectors.map((v) => [v.name, v] as const))('%s', (_name, v) => {
    const outcome = scoreExecution([v.expectation], v.findings, 0).outcomes[0]!;
    // `matched` is true exactly when a finding hits the expectation (for must_not_flag: it is violated).
    expect(outcome.matched).toBe(v.expected_match);
  });
});
