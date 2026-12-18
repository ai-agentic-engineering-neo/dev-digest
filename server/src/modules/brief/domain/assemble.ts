import type { BriefCoverage, BriefErrorCode, BriefSource, PrRiskBrief } from '@devdigest/shared';
import { addCounts } from '../../_shared/redact.js';
import { BRIEF_JSON_MAX_BYTES, BRIEF_SCHEMA_VERSION } from '../constants.js';
import type { BriefFacts, GroundedBrief, TrimCounts } from '../types.js';

/** Builds the `PrRiskBrief` from grounded (or degraded) content and fills `coverage` (AC-23). Pure. */
export function assembleBrief(input: {
  facts: BriefFacts;
  sources: BriefSource[];
  grounded: GroundedBrief | null;
  error: BriefErrorCode | null;
  meta: {
    headSha: string;
    filesHeadSha: string | null;
    generatedAt: string;
    provider: string;
    model: string;
    tokensIn: number | null;
    tokensOut: number | null;
    costUsd: number | null;
  };
  coverage: Omit<BriefCoverage, 'llm' | 'error' | 'trimmed'>;
}): PrRiskBrief {
  const { grounded, meta, coverage } = input;
  return {
    schema_version: BRIEF_SCHEMA_VERSION,
    head_sha: meta.headSha,
    files_head_sha: meta.filesHeadSha,
    summary: grounded?.summary ?? null,
    risks: grounded?.risks ?? [],
    review_focus: grounded?.review_focus ?? [],
    sources: input.sources,
    coverage: {
      llm: input.error === null ? 'ok' : 'failed',
      error: input.error,
      input_tokens_estimated: coverage.input_tokens_estimated,
      shed: coverage.shed,
      dropped: {
        risks: coverage.dropped.risks + (grounded?.dropped.risks ?? 0),
        focus: coverage.dropped.focus + (grounded?.dropped.focus ?? 0),
        text: coverage.dropped.text + (grounded?.dropped.text ?? 0),
        paths: coverage.dropped.paths + (grounded?.dropped.paths ?? 0),
      },
      adjusted: { severity: coverage.adjusted.severity + (grounded?.adjusted.severity ?? 0) },
      trimmed: { refs: 0, explanations: 0, reasons: 0, focus: 0, risks: 0 },
      files_without_patch: coverage.files_without_patch,
      redactions: {
        input: coverage.redactions.input,
        output: addCounts(coverage.redactions.output, grounded?.redactionsOutput ?? {}),
      },
    },
    generated_at: meta.generatedAt,
    provider: meta.provider,
    model: meta.model,
    tokens_in: meta.tokensIn,
    tokens_out: meta.tokensOut,
    cost_usd: meta.costUsd,
  };
}

const encoder = new TextEncoder();
const byteLength = (brief: PrRiskBrief): number => encoder.encode(JSON.stringify(brief)).length;

/**
 * AC-32 / D16: trims to at most `BRIEF_JSON_MAX_BYTES` UTF-8 bytes in the fixed step order,
 * one item at a time, re-measuring after each, counting every step in `coverage.trimmed`.
 * Returns null when the limit cannot be met (caller ends `brief_too_large`); never cuts silently. Pure.
 */
export function fitStorageLimit(brief: PrRiskBrief): { brief: PrRiskBrief; trimmed: TrimCounts } | null {
  const trimmed: TrimCounts = { refs: 0, explanations: 0, reasons: 0, focus: 0, risks: 0 };
  if (byteLength(brief) <= BRIEF_JSON_MAX_BYTES) return { brief, trimmed };

  const work: PrRiskBrief = { ...brief, risks: brief.risks.map((r) => ({ ...r, refs: [...r.refs] })), review_focus: [...brief.review_focus] };
  const done = (): { brief: PrRiskBrief; trimmed: TrimCounts } | null => {
    const prev = brief.coverage.trimmed;
    work.coverage = {
      ...work.coverage,
      trimmed: {
        refs: prev.refs + trimmed.refs,
        explanations: prev.explanations + trimmed.explanations,
        reasons: prev.reasons + trimmed.reasons,
        focus: prev.focus + trimmed.focus,
        risks: prev.risks + trimmed.risks,
      },
    };
    return byteLength(work) <= BRIEF_JSON_MAX_BYTES ? { brief: work, trimmed } : null;
  };
  // Counters are part of the measured JSON, so measure with the counters applied.
  const fits = (): boolean => done() !== null;

  // 1. refs beyond the first per risk, last risk backwards.
  for (let i = work.risks.length - 1; i >= 0; i--) {
    const risk = work.risks[i]!;
    while (risk.refs.length > 1) {
      risk.refs.pop();
      trimmed.refs += 1;
      if (fits()) return done();
    }
  }
  // 2. risk explanation -> null, last risk backwards.
  for (let i = work.risks.length - 1; i >= 0; i--) {
    const risk = work.risks[i]!;
    if (risk.explanation === null) continue;
    work.risks[i] = { ...risk, explanation: null };
    trimmed.explanations += 1;
    if (fits()) return done();
  }
  // 3. focus reason -> null, last item backwards.
  for (let i = work.review_focus.length - 1; i >= 0; i--) {
    const item = work.review_focus[i]!;
    if (item.reason === null) continue;
    work.review_focus[i] = { ...item, reason: null };
    trimmed.reasons += 1;
    if (fits()) return done();
  }
  // 4. focus items, last backwards.
  while (work.review_focus.length > 0) {
    work.review_focus.pop();
    trimmed.focus += 1;
    if (fits()) return done();
  }
  // 5. risks, last backwards.
  while (work.risks.length > 0) {
    work.risks.pop();
    trimmed.risks += 1;
    if (fits()) return done();
  }
  return null;
}
