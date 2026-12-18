import type { BriefFileRef, BriefFocusItem, BriefRisk, BriefRiskKind } from '@devdigest/shared';
import { addCounts, redactText } from '../../_shared/redact.js';
import { MAX_FOCUS_ITEMS, MAX_REASON_CHARS, MAX_RISKS, SIGNAL_TITLE_TEMPLATES } from '../constants.js';
import type { BriefFacts, GroundingContext, RedactionCounts, SignalKind } from '../types.js';
import { resolveEvidenceRef } from './grounding.js';
import { cleanText } from './text.js';

/** Risk kind per deterministic signal (AC-23 degraded risks). */
const SIGNAL_RISK_KIND: Record<SignalKind, BriefRiskKind> = {
  auth: 'auth',
  migration: 'data',
  config: 'config',
  dependency: 'dependency',
  ci: 'config',
  deleted_test: 'other',
  public_surface: 'api',
  scheduled_job: 'other',
  large_pr: 'other',
};

const refKey = (ref: BriefFileRef): string => `${ref.path}\u0000${ref.start_line ?? ''}`;

/**
 * AC-23: deterministic content of a degraded brief. Only facts feed it (no model text),
 * and every string passes the AC-42 redaction. `summary` stays null (set by assembly).
 */
export function buildDegradedContent(
  facts: BriefFacts,
  ctx: GroundingContext,
): { risks: BriefRisk[]; review_focus: BriefFocusItem[]; redactionsOutput: RedactionCounts } {
  let redactionsOutput: RedactionCounts = {};

  const risks: BriefRisk[] = [];
  for (const signal of facts.signals) {
    if (risks.length >= MAX_RISKS) break;
    const ref = resolveEvidenceRef(signal.id, ctx);
    if (!ref) continue;
    risks.push({
      title: SIGNAL_TITLE_TEMPLATES[signal.kind],
      severity: 'medium',
      kind: SIGNAL_RISK_KIND[signal.kind],
      basis: 'signal',
      explanation: null,
      refs: [ref],
      evidence: [signal.id],
    });
  }

  const focus: BriefFocusItem[] = [];
  const seen = new Set<string>();
  const push = (ref: BriefFileRef | null, reason: string | null, basis: BriefFocusItem['basis']): void => {
    if (!ref || focus.length >= MAX_FOCUS_ITEMS) return;
    const key = refKey(ref);
    if (seen.has(key)) return;
    seen.add(key);
    focus.push({ ref, reason, basis });
  };

  for (const severity of ['CRITICAL', 'WARNING']) {
    for (const finding of facts.findings) {
      if (finding.severity !== severity) continue;
      const cleaned = cleanText(finding.title, Number.MAX_SAFE_INTEGER);
      let reason: string | null = null;
      if (cleaned !== null) {
        const r = redactText(cleaned);
        redactionsOutput = addCounts(redactionsOutput, r.counts);
        reason = cleanText(r.text, MAX_REASON_CHARS);
      }
      push(resolveEvidenceRef(finding.id, ctx), reason, 'finding');
    }
  }

  const core = facts.files
    .map((file, index) => ({ file, index }))
    .filter(({ file }) => file.role === 'core')
    .sort((a, b) => b.file.additions + b.file.deletions - (a.file.additions + a.file.deletions) || a.index - b.index);
  for (const { file } of core) push(resolveEvidenceRef(file.id, ctx), null, 'core_change');

  return { risks, review_focus: focus, redactionsOutput };
}
