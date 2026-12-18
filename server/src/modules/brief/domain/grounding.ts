import type { BriefFileRef } from '@devdigest/shared';
import { addCounts, redactText, type RedactionCounts } from '../../_shared/redact.js';
import {
  MAX_EVIDENCE_PER_ITEM,
  MAX_EXPLANATION_CHARS,
  MAX_FOCUS_ITEMS,
  MAX_REASON_CHARS,
  MAX_REFS_PER_RISK,
  MAX_RISKS,
  MAX_RISK_TITLE_CHARS,
  MAX_SUMMARY_CHARS,
} from '../constants.js';
import type { BriefLlmOutput } from '../llm-schema.js';
import type { BriefFacts, GroundedBrief, GroundingContext, HunkFact } from '../types.js';
import { cleanText, inlineCodeTokens } from './text.js';

/** Evidence id prefixes that exist in the facts object (AC-16). */
const KNOWN_PREFIXES = ['file', 'hunk', 'finding', 'caller', 'symbol', 'endpoint', 'cron', 'scope', 'issue', 'doc', 'signal', 'dep'];
/** AC-20: the only anchor types a review-focus item may use. */
const FOCUS_PREFIXES = new Set(['hunk', 'finding', 'caller', 'file']);

const prefixOf = (id: string): string => id.slice(0, id.indexOf(':'));
const idExists = (id: string, facts: BriefFacts): boolean => {
  if (!KNOWN_PREFIXES.includes(prefixOf(id))) return false;
  return (
    facts.files.some((f) => f.id === id) ||
    facts.hunks.some((h) => h.id === id) ||
    facts.findings.some((f) => f.id === id) ||
    facts.callers.some((c) => c.id === id) ||
    facts.symbols.some((s) => s.id === id) ||
    facts.endpoints.some((e) => e.id === id) ||
    facts.crons.some((c) => c.id === id) ||
    facts.scopes.some((s) => s.id === id) ||
    facts.issues.some((i) => i.id === id) ||
    facts.docs.some((d) => d.id === id) ||
    facts.signals.some((s) => s.id === id) ||
    facts.deps.some((d) => d.id === id)
  );
};

const newSideEnd = (h: HunkFact): number => h.newStart + h.newLines - 1;

function diffRef(ctx: GroundingContext, path: string, range: { start: number; end: number } | null): BriefFileRef {
  const base = { path, location: 'diff' as const, sha: ctx.headSha };
  if (!range || !ctx.linesProven) return { ...base, start_line: null, end_line: null };
  const file = ctx.facts.files.find((f) => f.path === path);
  if (!file) return { ...base, start_line: null, end_line: null };
  // AC-19: clip to the first kept hunk of this file that intersects the range.
  for (const h of ctx.facts.hunks) {
    if (`file:${h.fileIndex}` !== file.id || h.newLines <= 0) continue;
    const c = h.newStart;
    const e = newSideEnd(h);
    if (range.start <= e && range.end >= c) {
      return { ...base, start_line: Math.max(range.start, c), end_line: Math.min(range.end, e) };
    }
  }
  return { ...base, start_line: null, end_line: null };
}

/** AC-18 table: evidence id -> ref, derived only from facts. Null = no ref. */
export function resolveEvidenceRef(id: string, ctx: GroundingContext): BriefFileRef | null {
  const { facts } = ctx;
  const inPr = (path: string) => facts.files.some((f) => f.path === path);
  switch (prefixOf(id)) {
    case 'file': {
      const f = facts.files.find((x) => x.id === id);
      return f ? diffRef(ctx, f.path, null) : null;
    }
    case 'hunk': {
      const h = facts.hunks.find((x) => x.id === id);
      const f = h ? facts.files.find((x) => x.id === `file:${h.fileIndex}`) : undefined;
      if (!h || !f) return null;
      return diffRef(ctx, f.path, h.newLines > 0 ? { start: h.newStart, end: newSideEnd(h) } : null);
    }
    case 'finding': {
      const f = facts.findings.find((x) => x.id === id);
      if (!f) return null;
      if (inPr(f.file)) return diffRef(ctx, f.file, { start: f.startLine, end: f.endLine });
      return { path: f.file, start_line: f.startLine, end_line: f.endLine, location: 'outside_diff', sha: ctx.headSha };
    }
    case 'caller': {
      const c = facts.callers.find((x) => x.id === id);
      if (!c) return null;
      if (inPr(c.file)) return diffRef(ctx, c.file, null);
      return { path: c.file, start_line: c.line, end_line: c.line, location: 'outside_diff', sha: facts.blast.indexSha };
    }
    case 'symbol': {
      const s = facts.symbols.find((x) => x.id === id);
      return s && inPr(s.file) ? diffRef(ctx, s.file, null) : null;
    }
    case 'dep': {
      const d = facts.deps.find((x) => x.id === id);
      if (!d || !inPr(d.path)) return null;
      return diffRef(ctx, d.path, d.line === null ? null : { start: d.line, end: d.line });
    }
    case 'signal': {
      const s = facts.signals.find((x) => x.id === id);
      return s && s.file !== null && inPr(s.file) ? diffRef(ctx, s.file, null) : null;
    }
    default:
      return null;
  }
}

const basename = (p: string): string => p.slice(p.lastIndexOf('/') + 1);

/** AC-22: values a text may quote in backticks when it cites these ids. */
function citedValues(ids: string[], facts: BriefFacts): Set<string> {
  const out = new Set<string>();
  const addPath = (p: string) => {
    out.add(p);
    out.add(basename(p));
  };
  for (const id of ids) {
    switch (prefixOf(id)) {
      case 'file': {
        const f = facts.files.find((x) => x.id === id);
        if (f) addPath(f.path);
        break;
      }
      case 'hunk': {
        const h = facts.hunks.find((x) => x.id === id);
        const f = h && facts.files.find((x) => x.id === `file:${h.fileIndex}`);
        if (f) addPath(f.path);
        break;
      }
      case 'finding': {
        const f = facts.findings.find((x) => x.id === id);
        if (f) addPath(f.file);
        break;
      }
      case 'caller': {
        const c = facts.callers.find((x) => x.id === id);
        if (c) {
          addPath(c.file);
          out.add(c.name);
        }
        break;
      }
      case 'symbol': {
        const s = facts.symbols.find((x) => x.id === id);
        if (s) {
          addPath(s.file);
          out.add(s.name);
        }
        break;
      }
      case 'dep': {
        const d = facts.deps.find((x) => x.id === id);
        if (d) {
          addPath(d.path);
          out.add(d.name);
        }
        break;
      }
      case 'signal': {
        const s = facts.signals.find((x) => x.id === id);
        if (s?.file) addPath(s.file);
        break;
      }
      case 'endpoint': {
        const e = facts.endpoints.find((x) => x.id === id);
        if (e) out.add(e.value);
        break;
      }
      case 'cron': {
        const c = facts.crons.find((x) => x.id === id);
        if (c) out.add(c.value);
        break;
      }
      case 'doc': {
        const d = facts.docs.find((x) => x.id === id);
        if (d) addPath(d.value);
        break;
      }
      default:
        break;
    }
  }
  return out;
}

export function groundOutput(output: BriefLlmOutput, ctx: GroundingContext): GroundedBrief {
  const { facts } = ctx;
  const dropped = { risks: 0, focus: 0, text: 0, paths: 0 };
  let adjustedSeverity = 0;
  let redactions: RedactionCounts = {};

  /** Strip control chars, redact (AC-42), then cap length (AC-21): a cap can never cut a secret in half. */
  const finish = (text: string, max: number): string | null => {
    const stripped = cleanText(text, Number.MAX_SAFE_INTEGER);
    if (stripped === null) return null;
    const r = redactText(stripped);
    redactions = addCounts(redactions, r.counts);
    return cleanText(r.text, max);
  };
  /** AC-22: text with a backtick token outside the cited facts becomes null (counted). */
  const guarded = (text: string, max: number, ids: string[]): string | null => {
    const cleaned = cleanText(text, Number.MAX_SAFE_INTEGER);
    if (cleaned === null) return null;
    const allowed = citedValues(ids, facts);
    if (inlineCodeTokens(cleaned).some((t) => !allowed.has(t))) {
      dropped.text += 1;
      return null;
    }
    return finish(cleaned, max);
  };

  const risks: GroundedBrief['risks'] = [];
  for (const r of output.risks) {
    const ids = [...new Set(r.evidence.filter((id) => idExists(id, facts)))].slice(0, MAX_EVIDENCE_PER_ITEM);
    const refs: BriefFileRef[] = [];
    const seen = new Set<string>();
    for (const id of ids) {
      const ref = resolveEvidenceRef(id, ctx);
      if (!ref) continue;
      const key = `${ref.path}\u0000${ref.start_line ?? ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      refs.push(ref);
    }
    const title = finish(r.title, MAX_RISK_TITLE_CHARS);
    if (refs.length === 0 || title === null || risks.length >= MAX_RISKS) {
      dropped.risks += 1;
      continue;
    }
    const basis = ids.some((id) => id.startsWith('finding:')) ? ('finding' as const) : ('inferred' as const);
    let severity = r.severity;
    if (basis === 'inferred' && severity === 'high') {
      severity = 'medium';
      adjustedSeverity += 1;
    }
    risks.push({
      title,
      severity,
      kind: r.kind,
      basis,
      explanation: guarded(r.explanation, MAX_EXPLANATION_CHARS, ids),
      refs: refs.slice(0, MAX_REFS_PER_RISK),
      evidence: ids,
    });
  }

  const focus: GroundedBrief['review_focus'] = [];
  const seenFocus = new Set<string>();
  for (const f of output.review_focus) {
    const ref = FOCUS_PREFIXES.has(prefixOf(f.anchor)) && idExists(f.anchor, facts) ? resolveEvidenceRef(f.anchor, ctx) : null;
    const key = ref ? `${ref.path}\u0000${ref.start_line ?? ''}` : '';
    if (!ref || seenFocus.has(key) || focus.length >= MAX_FOCUS_ITEMS) {
      dropped.focus += 1;
      continue;
    }
    seenFocus.add(key);
    focus.push({ ref, reason: guarded(f.reason, MAX_REASON_CHARS, [f.anchor]), basis: 'model' });
  }

  return {
    summary: finish(output.summary, MAX_SUMMARY_CHARS),
    risks,
    review_focus: focus,
    dropped,
    adjusted: { severity: adjustedSeverity },
    redactionsOutput: redactions,
  };
}
