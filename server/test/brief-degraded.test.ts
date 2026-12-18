import { describe, it, expect } from 'vitest';
import { PrRiskBrief, type BriefFileRef, type BriefRisk, type BriefSource } from '@devdigest/shared';
import { SIGNAL_TITLE_TEMPLATES } from '../src/modules/brief/constants.js';
import { assembleBrief, fitStorageLimit } from '../src/modules/brief/domain/assemble.js';
import { buildDegradedContent } from '../src/modules/brief/domain/degraded.js';
import type { BriefFacts, GroundedBrief, GroundingContext } from '../src/modules/brief/types.js';

/**
 * Degraded brief and assembly (spec pr-risk-brief): signal risks, finding/core
 * review focus, redaction of deterministic text, failed-LLM coverage, 64 KiB limit.
 * AC-23, AC-42 (+ AC-32 size limit, EC-50). Pure domain functions.
 */

const HEAD = 'head0001';
const SECRET = `sk_live_${'aB3dE5gH7jK9mN1pQ3sT'}`;

const file = (i: number, path: string, additions: number, deletions: number, role: 'core' | 'tests' = 'core') => ({
  id: `file:${i}`,
  path,
  role,
  additions,
  deletions,
  hasPatch: true,
});
const hunk = (fileIndex: number, hunkIndex: number, newStart: number, newLines: number) => ({
  id: `hunk:${fileIndex}.${hunkIndex}`,
  fileIndex,
  hunkIndex,
  oldStart: newStart,
  oldLines: newLines,
  newStart,
  newLines,
});

function facts(over: Partial<BriefFacts> = {}): BriefFacts {
  return {
    pr: { title: 'T', author: 'a', branch: 'b', base: 'main', additions: 1, deletions: 1 },
    description: null,
    files: [file(0, 'src/a.ts', 50, 10), file(1, 'src/b.ts', 8, 2), file(2, 'src/c.test.ts', 90, 9, 'tests')],
    hunks: [hunk(0, 0, 10, 11), hunk(0, 1, 40, 10)],
    findings: [
      { id: 'finding:0', file: 'src/a.ts', startLine: 12, endLine: 14, severity: 'CRITICAL', title: 'Crit title' },
      { id: 'finding:1', file: 'src/a.ts', startLine: 41, endLine: 41, severity: 'WARNING', title: 'Warn title' },
    ],
    symbols: [],
    callers: [],
    endpoints: [],
    crons: [],
    scopes: [],
    issues: [],
    docs: [],
    signals: [
      { id: 'signal:0', kind: 'auth', file: 'src/a.ts' },
      { id: 'signal:1', kind: 'large_pr', file: null },
    ],
    deps: [],
    intent: null,
    blast: { degraded: false, truncated: false, indexSha: null },
    ...over,
  };
}
const ctx = (f: BriefFacts, linesProven = true): GroundingContext => ({ facts: f, headSha: HEAD, linesProven });

describe('degraded content (AC-23, AC-42)', () => {
  it('AC-23 one risk per ref-bearing signal: fixed template title, severity medium, basis signal, file ref', () => {
    const { risks } = buildDegradedContent(facts(), ctx(facts()));
    expect(risks).toHaveLength(1);
    expect(risks[0]).toMatchObject({
      title: SIGNAL_TITLE_TEMPLATES.auth,
      severity: 'medium',
      basis: 'signal',
    });
    expect(risks[0]!.refs[0]).toEqual({ path: 'src/a.ts', start_line: null, end_line: null, location: 'diff', sha: HEAD });
  });

  it('AC-23 review focus lists open findings (CRITICAL first, finding basis, title as reason), then core files by churn', () => {
    const { review_focus } = buildDegradedContent(facts(), ctx(facts()));
    expect(review_focus.map((f) => [f.ref.path, f.basis])).toEqual([
      ['src/a.ts', 'finding'],
      ['src/a.ts', 'finding'],
      ['src/a.ts', 'core_change'],
      ['src/b.ts', 'core_change'],
    ]);
    expect(review_focus.map((f) => f.reason)).toEqual(['Crit title', 'Warn title', null, null]);
    expect(review_focus[0]!.ref).toMatchObject({ start_line: 12, end_line: 14, location: 'diff', sha: HEAD });
    expect(review_focus[2]!.ref.start_line).toBeNull();
  });

  it('AC-23 with an unproven revision the finding refs carry no line anchors (AC-19)', () => {
    const { review_focus } = buildDegradedContent(facts(), ctx(facts(), false));
    expect(review_focus.length).toBeGreaterThan(0);
    expect(review_focus.every((f) => f.ref.start_line === null && f.ref.end_line === null)).toBe(true);
  });

  it('AC-23 at most 8 review-focus items', () => {
    const many = Array.from({ length: 12 }, (_, i) => file(i, `src/m${i}.ts`, 20 - i, 0));
    const f = facts({ files: many, hunks: [], findings: [], signals: [] });
    const { review_focus } = buildDegradedContent(f, ctx(f));
    expect(review_focus).toHaveLength(8);
    expect(review_focus.map((x) => x.ref.path).slice(0, 2)).toEqual(['src/m0.ts', 'src/m1.ts']);
  });

  it('AC-42 a secret in a finding title is redacted in the focus reason and counted in redactionsOutput', () => {
    const f = facts({
      findings: [{ id: 'finding:0', file: 'src/a.ts', startLine: 12, endLine: 14, severity: 'CRITICAL', title: `Leaked ${SECRET}` }],
    });
    const { review_focus, redactionsOutput } = buildDegradedContent(f, ctx(f));
    expect(review_focus.length).toBeGreaterThan(0);
    expect(JSON.stringify(review_focus)).not.toContain(SECRET);
    expect(redactionsOutput['sk']).toBeGreaterThanOrEqual(1);
  });
});

describe('assembleBrief (AC-23, AC-42)', () => {
  const sources: BriefSource[] = [{ kind: 'pr_metadata', status: 'used', reason: null }];
  const meta = {
    headSha: HEAD,
    filesHeadSha: HEAD,
    generatedAt: '2026-12-09T10:00:00.000Z',
    provider: 'openai',
    model: 'gpt-4.1',
    tokensIn: null,
    tokensOut: null,
    costUsd: null,
  };
  const cov = {
    input_tokens_estimated: 1234,
    shed: { project_context: 0, description: 0, issues: 0, callers: 0, symbols: 0, files: 0, hunks: 0, findings: 0 },
    dropped: { risks: 0, focus: 0, text: 0, paths: 0 },
    adjusted: { severity: 0 },
    files_without_patch: 0,
    redactions: { input: { sk: 1 }, output: {} },
  };
  const grounded = (over: Partial<GroundedBrief> = {}): GroundedBrief => ({
    summary: null,
    risks: [],
    review_focus: [],
    dropped: { risks: 0, focus: 0, text: 0, paths: 0 },
    adjusted: { severity: 0 },
    redactionsOutput: {},
    ...over,
  });

  it('AC-23 a failed-LLM attempt assembles a degraded brief: llm failed, the error code, null summary, parseable', () => {
    const f = facts();
    const degraded = buildDegradedContent(f, ctx(f));
    const brief = assembleBrief({
      facts: f,
      sources,
      grounded: grounded({ risks: degraded.risks, review_focus: degraded.review_focus, redactionsOutput: degraded.redactionsOutput }),
      error: 'llm_timeout',
      meta,
      coverage: cov,
    });
    expect(PrRiskBrief.safeParse(brief).success).toBe(true);
    expect(brief.coverage.llm).toBe('failed');
    expect(brief.coverage.error).toBe('llm_timeout');
    expect(brief.summary).toBeNull();
    expect(brief.risks).toHaveLength(1);
    expect(brief.review_focus.length).toBeGreaterThan(0);
    expect(brief.head_sha).toBe(HEAD);
    expect(brief.files_head_sha).toBe(HEAD);
    expect(brief.provider).toBe('openai');
    expect(brief.coverage.input_tokens_estimated).toBe(1234);
    expect(brief.sources).toEqual(sources);
  });

  it('AC-23 a successful attempt assembles llm ok with no error, the summary, and zero trimming', () => {
    const f = facts();
    const risk: BriefRisk = {
      title: 'Session expiry handling',
      severity: 'medium',
      kind: 'auth',
      basis: 'inferred',
      explanation: null,
      refs: [{ path: 'src/a.ts', start_line: null, end_line: null, location: 'diff', sha: HEAD }],
      evidence: ['file:0'],
    };
    const brief = assembleBrief({
      facts: f,
      sources,
      grounded: grounded({ summary: 'Why this PR exists.', risks: [risk] }),
      error: null,
      meta: { ...meta, tokensIn: 2500, tokensOut: 400, costUsd: 0.014 },
      coverage: cov,
    });
    expect(PrRiskBrief.safeParse(brief).success).toBe(true);
    expect(brief.coverage).toMatchObject({
      llm: 'ok',
      error: null,
      trimmed: { refs: 0, explanations: 0, reasons: 0, focus: 0, risks: 0 },
    });
    expect(brief.summary).toBe('Why this PR exists.');
    expect([brief.tokens_in, brief.tokens_out, brief.cost_usd]).toEqual([2500, 400, 0.014]);
    expect(brief.coverage.redactions.input).toEqual({ sk: 1 });
  });

  it('AC-23 with no grounded content the brief is empty but valid: null summary, no risks, no focus', () => {
    const brief = assembleBrief({ facts: facts(), sources, grounded: null, error: 'no_llm_key', meta, coverage: cov });
    expect(PrRiskBrief.safeParse(brief).success).toBe(true);
    expect(brief.coverage.error).toBe('no_llm_key');
    expect(brief.summary).toBeNull();
    expect(brief.risks).toEqual([]);
    expect(brief.review_focus).toEqual([]);
  });
});

describe('storage limit (AC-32, EC-50)', () => {
  const ref = (path: string): BriefFileRef => ({ path, start_line: null, end_line: null, location: 'diff', sha: HEAD });
  const bytes = (b: unknown) => Buffer.byteLength(JSON.stringify(b), 'utf8');
  function briefWith(over: Partial<PrRiskBrief>): PrRiskBrief {
    const f = facts();
    return {
      ...assembleBrief({
        facts: f,
        sources: [],
        grounded: null,
        error: null,
        meta: {
          headSha: HEAD,
          filesHeadSha: HEAD,
          generatedAt: '2026-12-09T10:00:00.000Z',
          provider: 'openai',
          model: 'gpt-4.1',
          tokensIn: 1,
          tokensOut: 1,
          costUsd: 0,
        },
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
  const risk = (i: number, refs: number): BriefRisk => ({
    title: `Risk ${i}`,
    severity: 'medium',
    kind: 'other',
    basis: 'inferred',
    explanation: 'e'.repeat(400),
    refs: Array.from({ length: refs }, (_, j) => ref(`src/${'€'.repeat(480)}-${i}-${j}.ts`)),
    evidence: ['file:0'],
  });

  it('AC-32 a brief under 64 KiB is returned unchanged with zero trimming', () => {
    const small = briefWith({ risks: [risk(0, 1)] });
    const r = fitStorageLimit(small);
    expect(r).not.toBeNull();
    expect(r!.brief).toEqual(small);
    expect(r!.trimmed).toEqual({ refs: 0, explanations: 0, reasons: 0, focus: 0, risks: 0 });
  });

  it('EC-50 (AC-32) an oversized brief is trimmed deterministically, refs beyond the first first, and counted', () => {
    const big = briefWith({ risks: Array.from({ length: 6 }, (_, i) => risk(i, 12)) });
    expect(bytes(big)).toBeGreaterThan(65536);
    const r = fitStorageLimit(big);
    expect(r).not.toBeNull();
    expect(bytes(r!.brief)).toBeLessThanOrEqual(65536);
    expect(r!.trimmed.refs).toBeGreaterThan(0);
    expect(r!.trimmed.explanations).toBe(0);
    expect(r!.trimmed.risks).toBe(0);
    expect(r!.brief.risks).toHaveLength(6);
    expect(r!.brief.risks.every((x) => x.refs.length >= 1)).toBe(true);
  });

  it('EC-50 (AC-32) content the trim steps cannot shrink yields null (brief_too_large), never silent truncation', () => {
    const huge = briefWith({ summary: 'x'.repeat(70000) });
    expect(fitStorageLimit(huge)).toBeNull();
  });
});
