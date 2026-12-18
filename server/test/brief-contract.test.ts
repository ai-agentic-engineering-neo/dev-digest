import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BriefCoverage,
  BriefFileRef,
  BriefFocusItem,
  BriefGeneration,
  BriefRisk,
  BriefSource,
  BriefSourceKind,
  PrBriefState,
  PrRiskBrief,
  PrBrief,
  Risk,
  type StructuredRequest,
} from '@devdigest/shared';
import { z } from 'zod';

/**
 * PR Risk Brief contracts (spec pr-risk-brief, AC-37): additive exports,
 * explicit nullables, every field required, byte-identical in both vendor copies.
 */

const SOURCE_KINDS = [
  'pr_metadata',
  'diff',
  'intent',
  'blast_radius',
  'findings',
  'linked_issues',
  'description',
  'project_context',
] as const;

const ref = {
  path: 'src/auth/session.ts',
  start_line: 10,
  end_line: 12,
  location: 'diff' as const,
  sha: 'abc1234',
};

const coverage = {
  llm: 'ok' as const,
  error: null,
  input_tokens_estimated: 2400,
  shed: { project_context: 0, description: 0, issues: 0, callers: 0, symbols: 0, files: 0, hunks: 0, findings: 0 },
  dropped: { risks: 0, focus: 0, text: 0, paths: 0 },
  adjusted: { severity: 0 },
  trimmed: { refs: 0, explanations: 0, reasons: 0, focus: 0, risks: 0 },
  files_without_patch: 0,
  redactions: { input: {}, output: {} },
};

const brief = {
  schema_version: 1,
  head_sha: 'abc1234',
  files_head_sha: 'abc1234',
  summary: 'Moves session handling to a token store.',
  risks: [
    {
      title: 'Session expiry handling in auth middleware',
      severity: 'medium' as const,
      kind: 'auth' as const,
      basis: 'inferred' as const,
      explanation: null,
      refs: [ref],
      evidence: ['file:0'],
    },
  ],
  review_focus: [{ ref, reason: null, basis: 'model' as const }],
  sources: SOURCE_KINDS.map((kind) => ({ kind, status: 'used' as const, reason: null })),
  coverage,
  generated_at: '2026-12-09T10:00:00.000Z',
  provider: 'openai',
  model: 'gpt-4.1',
  tokens_in: 2500,
  tokens_out: 400,
  cost_usd: 0.014,
};

const state = {
  brief,
  latest_generation: {
    generation_id: '11111111-1111-4111-8111-111111111111',
    status: 'succeeded' as const,
    error: null,
    requested_at: '2026-12-09T10:00:00.000Z',
    started_at: '2026-12-09T10:00:01.000Z',
    finished_at: '2026-12-09T10:00:09.000Z',
  },
  stale: false,
  stale_reasons: [],
  pr_head_sha: 'abc1234',
};

describe('brief contracts (AC-37)', () => {
  it('AC-37 accepts a complete PrRiskBrief and a PrBriefState wrapping it', () => {
    expect(PrRiskBrief.safeParse(brief).success).toBe(true);
    expect(PrBriefState.safeParse(state).success).toBe(true);
    // state "never": explicit nulls, no brief, no generation
    expect(
      PrBriefState.safeParse({ brief: null, latest_generation: null, stale: false, stale_reasons: [], pr_head_sha: 'x' })
        .success,
    ).toBe(true);
  });

  it('AC-37 BriefSourceKind lists exactly the eight source kinds', () => {
    expect([...BriefSourceKind.options].sort()).toEqual([...SOURCE_KINDS].sort());
    expect(BriefSource.safeParse({ kind: 'intent', status: 'missing', reason: 'intent_missing' }).success).toBe(true);
    expect(BriefSource.safeParse({ kind: 'telemetry', status: 'used', reason: null }).success).toBe(false);
  });

  it('AC-37 nullable fields are explicit: omitting one is rejected, null is accepted', () => {
    const { files_head_sha: _a, ...noFilesHead } = brief;
    expect(PrRiskBrief.safeParse(noFilesHead).success).toBe(false);
    const { sha: _b, ...refNoSha } = ref;
    expect(BriefFileRef.safeParse(refNoSha).success).toBe(false);
    expect(BriefFileRef.safeParse({ ...ref, start_line: null, end_line: null, sha: null }).success).toBe(true);
    const { explanation: _c, ...riskNoExplanation } = brief.risks[0]!;
    expect(BriefRisk.safeParse(riskNoExplanation).success).toBe(false);
    const { reason: _d, ...focusNoReason } = brief.review_focus[0]!;
    expect(BriefFocusItem.safeParse(focusNoReason).success).toBe(false);
    const { started_at: _e, ...genNoStarted } = state.latest_generation;
    expect(BriefGeneration.safeParse(genNoStarted).success).toBe(false);
    const { input_tokens_estimated: _f, ...covNoEstimate } = coverage;
    expect(BriefCoverage.safeParse(covNoEstimate).success).toBe(false);
  });

  it('AC-37 BriefRisk carries basis finding|inferred|signal and BriefFocusItem basis model|finding|core_change', () => {
    for (const basis of ['finding', 'inferred', 'signal']) {
      expect(BriefRisk.safeParse({ ...brief.risks[0], basis }).success).toBe(true);
    }
    expect(BriefRisk.safeParse({ ...brief.risks[0], basis: 'model' }).success).toBe(false);
    for (const basis of ['model', 'finding', 'core_change']) {
      expect(BriefFocusItem.safeParse({ ...brief.review_focus[0], basis }).success).toBe(true);
    }
    expect(BriefFocusItem.safeParse({ ...brief.review_focus[0], basis: 'signal' }).success).toBe(false);
  });

  it('AC-37 rejects out-of-bounds output: 0 or 4 refs, 7 risks, 9 focus items, 6 evidence ids', () => {
    expect(BriefRisk.safeParse({ ...brief.risks[0], refs: [] }).success).toBe(false);
    expect(BriefRisk.safeParse({ ...brief.risks[0], refs: [ref, ref, ref, ref] }).success).toBe(false);
    expect(BriefRisk.safeParse({ ...brief.risks[0], evidence: ['a', 'b', 'c', 'd', 'e', 'f'] }).success).toBe(false);
    expect(PrRiskBrief.safeParse({ ...brief, risks: Array(7).fill(brief.risks[0]) }).success).toBe(false);
    expect(PrRiskBrief.safeParse({ ...brief, review_focus: Array(9).fill(brief.review_focus[0]) }).success).toBe(false);
  });

  it('AC-37 BriefGeneration.error is the AC-31 set plus interrupted and enqueue_failed', () => {
    const codes = [
      'llm_schema',
      'llm_timeout',
      'llm_error',
      'no_llm_key',
      'input_too_large',
      'brief_too_large',
      'revision_changed',
      'pr_not_found',
      'internal',
      'interrupted',
      'enqueue_failed',
    ];
    for (const error of codes) {
      expect(BriefGeneration.safeParse({ ...state.latest_generation, status: 'failed', error }).success).toBe(true);
    }
    expect(BriefGeneration.safeParse({ ...state.latest_generation, error: 'boom' }).success).toBe(false);
  });

  it('AC-37 BriefCoverage requires llm, error, estimate, shed, dropped, adjusted, trimmed, files_without_patch, redactions', () => {
    expect(BriefCoverage.safeParse(coverage).success).toBe(true);
    for (const key of Object.keys(coverage)) {
      const copy: Record<string, unknown> = { ...coverage };
      delete copy[key];
      expect(BriefCoverage.safeParse(copy).success, `missing ${key}`).toBe(false);
    }
  });

  it('AC-37 existing exports Risk and PrBrief keep their legacy shape', () => {
    expect(Risk.safeParse({ kind: 'k', title: 't', explanation: 'e', severity: 'low', file_refs: ['a.ts'] }).success).toBe(true);
    expect(Object.keys(PrBrief.shape).sort()).toEqual(['blast', 'history', 'intent', 'risks']);
  });

  it('AC-37 StructuredRequest accepts an optional numeric transportRetries (type-level)', () => {
    const req: StructuredRequest<{ a: string }> = {
      model: 'm',
      schema: z.object({ a: z.string() }),
      schemaName: 's',
      messages: [],
      transportRetries: 0,
    };
    expect(req.transportRetries).toBe(0);
  });

  it('AC-37 brief.ts and adapters.ts are byte-identical in the server and client vendor copies', () => {
    const server = join(__dirname, '../src/vendor/shared');
    const client = join(__dirname, '../../client/src/vendor/shared');
    for (const file of ['contracts/brief.ts', 'adapters.ts']) {
      expect(readFileSync(join(client, file), 'utf8')).toBe(readFileSync(join(server, file), 'utf8'));
    }
  });
});
