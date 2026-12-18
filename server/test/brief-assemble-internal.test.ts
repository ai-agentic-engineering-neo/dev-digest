import { describe, it, expect } from 'vitest';
import type { BriefFileRef, BriefFocusItem, BriefRisk, PrRiskBrief } from '@devdigest/shared';
import { assembleBrief, fitStorageLimit } from '../src/modules/brief/domain/assemble.js';
import type { BriefFacts } from '../src/modules/brief/types.js';

const HEAD = 'head0001';
const LIMIT = 65536;
const bytes = (b: unknown) => Buffer.byteLength(JSON.stringify(b), 'utf8');
const ref = (path: string): BriefFileRef => ({ path, start_line: null, end_line: null, location: 'diff', sha: HEAD });

const emptyFacts = {} as BriefFacts;
function base(over: Partial<PrRiskBrief> = {}, error: 'llm_timeout' | null = null): PrRiskBrief {
  return {
    ...assembleBrief({
      facts: emptyFacts,
      sources: [],
      grounded: null,
      error,
      meta: { headSha: HEAD, filesHeadSha: HEAD, generatedAt: '2026-12-09T10:00:00.000Z', provider: 'p', model: 'm', tokensIn: null, tokensOut: null, costUsd: null },
      coverage: {
        input_tokens_estimated: 1,
        shed: { project_context: 0, description: 0, issues: 0, callers: 0, symbols: 0, files: 0, hunks: 0, findings: 0 },
        dropped: { risks: 0, focus: 0, text: 0, paths: 0 },
        adjusted: { severity: 0 },
        files_without_patch: 0,
        redactions: { input: {}, output: {} },
      },
    }),
    ...over,
  };
}
const risk = (i: number, refs: number, explLen = 400): BriefRisk => ({
  title: `Risk ${i}`,
  severity: 'medium',
  kind: 'other',
  basis: 'inferred',
  explanation: 'e'.repeat(explLen),
  refs: Array.from({ length: refs }, (_, j) => ref(`src/${'x'.repeat(400)}-${i}-${j}.ts`)),
  evidence: ['file:0'],
});
const focus = (i: number, reasonLen: number): BriefFocusItem => ({
  ref: ref(`src/f${i}.ts`),
  reason: 'r'.repeat(reasonLen),
  basis: 'model',
});

describe('fitStorageLimit order and counters (AC-32)', () => {
  it('AC-32 (a) trims refs first, then explanations, in the exact order with counters', () => {
    // Refs alone cannot fit it: explanations must go too, but reasons/focus/risks stay.
    const big = base({ risks: Array.from({ length: 6 }, (_, i) => risk(i, 3, 12000)), review_focus: [focus(0, 50)] });
    expect(bytes(big)).toBeGreaterThan(LIMIT);
    const r = fitStorageLimit(big)!;
    expect(r).not.toBeNull();
    expect(bytes(r.brief)).toBeLessThanOrEqual(LIMIT);
    expect(r.trimmed.refs).toBe(12); // all refs beyond the first of 6 risks
    expect(r.trimmed.explanations).toBeGreaterThan(0);
    expect(r.trimmed.reasons).toBe(0);
    expect(r.trimmed.focus).toBe(0);
    expect(r.trimmed.risks).toBe(0);
    // Last risk backwards: the earliest risks keep their explanation longest.
    const nulls = r.brief.risks.map((x) => x.explanation === null);
    const firstNull = nulls.indexOf(true);
    expect(nulls.slice(firstNull).every(Boolean)).toBe(true);
    expect(nulls[nulls.length - 1]).toBe(true);
    expect(r.brief.coverage.trimmed).toEqual(r.trimmed);
  });

  it('AC-32 (a) continues through reasons, focus items and risks when nothing else is enough', () => {
    const big = base({
      risks: Array.from({ length: 2 }, (_, i) => risk(i, 1, 100)),
      review_focus: Array.from({ length: 8 }, (_, i) => focus(i, 20000)),
    });
    expect(bytes(big)).toBeGreaterThan(LIMIT);
    const r = fitStorageLimit(big)!;
    expect(bytes(r.brief)).toBeLessThanOrEqual(LIMIT);
    expect(r.trimmed.refs).toBe(0);
    expect(r.trimmed.explanations).toBe(2);
    expect(r.trimmed.reasons).toBeGreaterThan(0);
    expect(r.brief.review_focus.length + r.trimmed.focus).toBe(8);
  });

  it('AC-32 (b) a degraded brief inflated past the limit is trimmed by the same steps', () => {
    const big = base({ risks: Array.from({ length: 6 }, (_, i) => risk(i, 1, 10)), review_focus: Array.from({ length: 8 }, (_, i) => focus(i, 9000)) }, 'llm_timeout');
    expect(bytes(big)).toBeGreaterThan(LIMIT);
    const r = fitStorageLimit(big)!;
    expect(bytes(r.brief)).toBeLessThanOrEqual(LIMIT);
    expect(r.brief.coverage.llm).toBe('failed');
    expect(r.trimmed.reasons).toBeGreaterThan(0);
    expect(r.brief.coverage.trimmed).toEqual(r.trimmed);
  });

  it('AC-32 (c) a non-trimmable part alone over the limit returns null for the LLM and the degraded variant', () => {
    expect(fitStorageLimit(base({ summary: 'x'.repeat(70000) }))).toBeNull();
    expect(fitStorageLimit(base({ summary: 'x'.repeat(70000), risks: [risk(0, 3)] }, 'llm_timeout'))).toBeNull();
  });

  it('AC-32 (d) identical input gives identical output and does not mutate the input', () => {
    const big = base({ risks: Array.from({ length: 6 }, (_, i) => risk(i, 3, 12000)) });
    const snapshot = JSON.stringify(big);
    const a = fitStorageLimit(big);
    const b = fitStorageLimit(big);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.stringify(big)).toBe(snapshot);
  });
});
