import type { Finding } from '@devdigest/shared';

/**
 * applyScopeFilter — deterministic scope filter, run AFTER citation grounding and
 * BEFORE scoring. The model only tags `finding.scope`; this function decides what
 * is shown (server spec M3, decisions D-A and D-B):
 *
 * - In-scope findings and findings without a scope tag are always kept.
 * - Security-class findings (category `security`, kind `secret_leak` or
 *   `lethal_trifecta`) are never dropped or collapsed, whatever their scope (D-A).
 * - Out-of-scope "serious" findings (CRITICAL of any category, WARNING with
 *   category `bug`) are collapsed into ONE kept signal: the most severe, then the
 *   highest confidence. Its rationale gets a note listing the others (D-B).
 * - Every other out-of-scope finding (other WARNING, all SUGGESTION) is dropped.
 *
 * `apply: false` (intent missing, stale or low confidence) keeps every finding
 * unchanged with its tag: tag only, no filtering.
 */

export interface ScopeFilterOptions {
  apply: boolean;
}

export interface ScopeDropped {
  finding: Finding;
  reason: string;
}

export interface ScopeFilterResult {
  /** Findings to show, in input order (the collapsed signal keeps its position). */
  kept: Finding[];
  /** Out-of-scope findings removed from the review. */
  dropped: ScopeDropped[];
  /** Out-of-scope serious findings folded into the one kept signal (not in `kept`). */
  collapsed: Finding[];
}

export const SCOPE_DROP_REASON = 'out of scope';
/** Max collapsed findings named in the kept signal's note. */
const MAX_NOTE_ITEMS = 5;

const SEVERITY_RANK: Record<Finding['severity'], number> = {
  CRITICAL: 2,
  WARNING: 1,
  SUGGESTION: 0,
};

/** D-A: never filtered by scope. */
export function isSecurityClass(f: Finding): boolean {
  return f.category === 'security' || f.kind === 'secret_leak' || f.kind === 'lethal_trifecta';
}

/** D-B: serious enough to surface even when out of scope. */
export function isSerious(f: Finding): boolean {
  return f.severity === 'CRITICAL' || (f.severity === 'WARNING' && f.category === 'bug');
}

function collapseNote(others: Finding[]): string {
  const named = others
    .slice(0, MAX_NOTE_ITEMS)
    .map((f) => `${f.title} (${f.file}:${f.start_line})`)
    .join('; ');
  const rest = others.length > MAX_NOTE_ITEMS ? `; … and ${others.length - MAX_NOTE_ITEMS} more` : '';
  return `+${others.length} more out-of-scope issue(s): ${named}${rest}`;
}

export function applyScopeFilter(findings: Finding[], opts: ScopeFilterOptions): ScopeFilterResult {
  if (!opts.apply) return { kept: [...findings], dropped: [], collapsed: [] };

  const dropped: ScopeDropped[] = [];
  const serious: Finding[] = [];
  for (const f of findings) {
    if (f.scope !== 'out' || isSecurityClass(f)) continue;
    if (isSerious(f)) serious.push(f);
    else dropped.push({ finding: f, reason: SCOPE_DROP_REASON });
  }

  // Most severe first, then highest confidence; stable for ties (input order).
  const ranked = [...serious].sort(
    (a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || b.confidence - a.confidence,
  );
  const signal = ranked[0];
  const collapsed = ranked.slice(1);
  const removed = new Set<Finding>([...dropped.map((d) => d.finding), ...collapsed]);

  const kept: Finding[] = [];
  for (const f of findings) {
    if (removed.has(f)) continue;
    if (f === signal && collapsed.length > 0) {
      kept.push({ ...f, rationale: `${f.rationale}\n\n${collapseNote(collapsed)}` });
    } else {
      kept.push(f);
    }
  }
  return { kept, dropped, collapsed };
}
