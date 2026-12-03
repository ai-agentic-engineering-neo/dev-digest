/** Pure presentation of runs and findings for MCP tool results (no I/O, no SDK). */
import type { FindingRecord, RunResult, Severity } from '@devdigest/shared';
import { MAX_OUTPUT_CHARS, MESSAGE_MAX, RATIONALE_MAX, SUGGESTION_MAX, SUMMARY_MAX } from '../constants.js';

export const SEVERITY_RANK: Record<Severity, number> = { CRITICAL: 0, WARNING: 1, SUGGESTION: 2 };

export interface SeverityCounts {
  CRITICAL: number;
  WARNING: number;
  SUGGESTION: number;
}

export interface CompactFinding {
  severity: Severity;
  file: string;
  line: number;
  title: string;
  message: string;
}

export interface DetailedFinding extends CompactFinding {
  category: string;
  end_line: number;
  confidence: number;
  rationale: string;
  suggestion?: string;
}

export interface RunOutcome {
  run_id: string;
  status: string;
  agent?: string;
  verdict?: string;
  score?: number;
  summary?: string;
  findings?: (CompactFinding | DetailedFinding)[];
  omitted?: number;
  dismissed_hidden?: number;
  counts?: SeverityCounts;
  hint?: string;
}

/** `text` cut to `max` characters, ending with an ellipsis when cut. */
export function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, Math.max(0, max - 1))}…`;
}

/** First sentence of `text` (whitespace collapsed); the whole text if none ends. */
export function firstSentence(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  const m = /^.*?[.!?](?=\s|$)/.exec(flat);
  return m ? m[0] : flat;
}

/** Non-dismissed findings, filtered by minimum severity, sorted and capped. */
export function selectFindings(
  findings: FindingRecord[],
  opts: { minSeverity?: Severity | undefined; limit: number },
): { shown: FindingRecord[]; omitted: number; dismissedHidden: number; counts: SeverityCounts } {
  const visible = findings.filter((f) => !f.dismissed_at);
  const dismissedHidden = findings.length - visible.length;
  const counts: SeverityCounts = { CRITICAL: 0, WARNING: 0, SUGGESTION: 0 };
  for (const f of visible) counts[f.severity] += 1;
  const maxRank = opts.minSeverity ? SEVERITY_RANK[opts.minSeverity] : Number.POSITIVE_INFINITY;
  const eligible = visible
    .filter((f) => SEVERITY_RANK[f.severity] <= maxRank)
    .sort(
      (a, b) =>
        SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
        a.file.localeCompare(b.file) ||
        a.start_line - b.start_line,
    );
  const shown = eligible.slice(0, opts.limit);
  return { shown, omitted: eligible.length - shown.length, dismissedHidden, counts };
}

export function compactFinding(f: FindingRecord): CompactFinding {
  return {
    severity: f.severity,
    file: f.file,
    line: f.start_line,
    title: f.title,
    message: clip(firstSentence(f.rationale), MESSAGE_MAX),
  };
}

export function detailedFinding(f: FindingRecord): DetailedFinding {
  return {
    ...compactFinding(f),
    category: f.category,
    end_line: f.end_line,
    confidence: f.confidence,
    rationale: clip(f.rationale, RATIONALE_MAX),
    ...(f.suggestion ? { suggestion: clip(f.suggestion, SUGGESTION_MAX) } : {}),
  };
}

/** Compact outcome of a run, rendered to text by `outcomeText` (run must not be `running`/`failed`). */
export function buildRunOutcome(
  result: RunResult,
  opts: { limit: number; detailed?: boolean; minSeverity?: Severity | undefined; withCounts?: boolean },
): RunOutcome {
  const { run, review } = result;
  const sel = selectFindings(review?.findings ?? [], { minSeverity: opts.minSeverity, limit: opts.limit });
  const out: RunOutcome = {
    run_id: run.run_id,
    status: run.status ?? 'unknown',
    ...(run.agent_name ? { agent: run.agent_name } : {}),
    ...(review?.verdict ? { verdict: review.verdict } : {}),
    ...((review?.score ?? run.score) != null ? { score: (review?.score ?? run.score) as number } : {}),
    ...(review?.summary ? { summary: clip(review.summary, SUMMARY_MAX) } : {}),
    findings: sel.shown.map(opts.detailed ? detailedFinding : compactFinding),
    omitted: sel.omitted,
    dismissed_hidden: sel.dismissedHidden,
    ...(opts.withCounts ? { counts: sel.counts } : {}),
  };
  if (sel.omitted > 0) {
    out.hint = `${sel.omitted} more — call get_findings(run_id, limit=25) or filter by severity`;
  }
  return out;
}

/** Header line + the untrusted review part (summary, findings) in a data block + hint. */
export function outcomeText(header: string, outcome: RunOutcome): string {
  const parts = [header];
  if (outcome.summary !== undefined || (outcome.findings?.length ?? 0) > 0) {
    parts.push(
      wrapData(
        'review',
        `run:${outcome.run_id}`,
        JSON.stringify({ summary: outcome.summary, findings: outcome.findings ?? [] }),
      ),
    );
  }
  if (outcome.hint) parts.push(outcome.hint);
  return parts.join('\n');
}

/** Wrap untrusted text in a labelled block; a closing tag inside the text is escaped. */
export function wrapData(kind: string, source: string, text: string): string {
  const attr = (v: string) => v.replace(/["<>\r\n]/g, '');
  const safe = text.replace(/<\/devdigest-data/gi, '<\\/devdigest-data');
  return `<devdigest-data kind="${attr(kind)}" source="${attr(source)}">\n${safe}\n</devdigest-data>`;
}

const TRUNCATION_NOTICE = `\n[output truncated at ${MAX_OUTPUT_CHARS} chars — narrow the request]`;

/** Hard cap on the characters of any outgoing text. */
export function capOutput(text: string): string {
  if (text.length <= MAX_OUTPUT_CHARS) return text;
  return text.slice(0, MAX_OUTPUT_CHARS - TRUNCATION_NOTICE.length) + TRUNCATION_NOTICE;
}
