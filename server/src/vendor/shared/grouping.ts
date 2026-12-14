import type { FindingGroup, FindingGroupMember } from './contracts/observability.js';
import type { Severity } from './contracts/findings.js';

/**
 * Finding grouping: one pure, deterministic rule (no I/O, no LLM) shared by the
 * server (multi-agent results) and the client (PR Findings tab).
 *
 * Two findings are similar when they come from different agent runs, their
 * normalized file paths are equal, their inclusive line ranges overlap, and
 * either their categories are equal or the Jaccard similarity of their
 * lower-cased title word sets is at least SIMILARITY_JACCARD. Groups are the
 * connected sets of similar findings. Type imports only: no zod at runtime.
 */

export const SIMILARITY_JACCARD = 0.5;

/** A finding flattened with its author, ready for grouping. */
export interface GroupableFinding {
  id: string;
  run_id: string;
  agent_id: string | null;
  agent_name: string;
  /** Position of the agent in the selection order (earlier wins ties). */
  agent_order: number;
  file: string;
  start_line: number;
  end_line: number;
  category: string;
  title: string;
  severity: Severity;
  confidence: number;
  rationale: string;
  suggestion: string | null;
}

export interface GroupingResult {
  groups: FindingGroup[];
  singles: GroupableFinding[];
}

const SEVERITY_RANK: Record<Severity, number> = { CRITICAL: 3, WARNING: 2, SUGGESTION: 1 };

/** Remove a leading `./` and turn `\` into `/`. */
export function normalizePath(p: string): string {
  let out = p.replace(/\\/g, '/');
  while (out.startsWith('./')) out = out.slice(2);
  return out;
}

/** Lower-cased title words (split on non-alphanumerics, empties dropped), distinct. */
export function titleWords(t: string): Set<string> {
  return new Set(
    t
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length > 0),
  );
}

/** Jaccard similarity of two word sets; 0 when either is empty. */
export function titleJaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const w of a) if (b.has(w)) inter++;
  return inter / (a.size + b.size - inter);
}

interface Prepared {
  f: GroupableFinding;
  file: string;
  lo: number;
  hi: number;
  words: Set<string>;
}

function prepare(f: GroupableFinding): Prepared {
  return {
    f,
    file: normalizePath(f.file),
    lo: Math.min(f.start_line, f.end_line),
    hi: Math.max(f.start_line, f.end_line),
    words: titleWords(f.title),
  };
}

function similar(a: Prepared, b: Prepared): boolean {
  if (a.f.run_id === b.f.run_id) return false;
  if (a.file !== b.file) return false;
  if (a.lo > b.hi || b.lo > a.hi) return false;
  return a.f.category === b.f.category || titleJaccard(a.words, b.words) >= SIMILARITY_JACCARD;
}

/** Whether two findings are directly similar (REQ-63/68). */
export function areSimilar(a: GroupableFinding, b: GroupableFinding): boolean {
  return similar(prepare(a), prepare(b));
}

function cmp(a: string | number, b: string | number): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function byStableOrder(a: Prepared, b: Prepared): number {
  return (
    cmp(a.f.agent_order, b.f.agent_order) ||
    cmp(a.file, b.file) ||
    cmp(a.f.start_line, b.f.start_line) ||
    cmp(a.f.id, b.f.id)
  );
}

/** Highest severity, then highest confidence, then earliest agent, then id. */
function byRepresentative(a: Prepared, b: Prepared): number {
  return (
    SEVERITY_RANK[b.f.severity] - SEVERITY_RANK[a.f.severity] ||
    b.f.confidence - a.f.confidence ||
    byStableOrder(a, b)
  );
}

function toMember(f: GroupableFinding): FindingGroupMember {
  return {
    finding_id: f.id,
    agent_id: f.agent_id,
    agent_name: f.agent_name,
    run_id: f.run_id,
    severity: f.severity,
    confidence: f.confidence,
    title: f.title,
    rationale: f.rationale,
    suggestion: f.suggestion,
  };
}

/**
 * Group similar findings. The result does not depend on input order. Groups
 * hold 2+ findings; every other finding is returned unchanged in `singles`.
 */
export function groupFindings(findings: GroupableFinding[]): GroupingResult {
  const items = findings.map(prepare).sort(byStableOrder);
  const n = items.length;

  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]!]!;
      i = parent[i]!;
    }
    return i;
  };

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (similar(items[i]!, items[j]!)) {
        const ri = find(i);
        const rj = find(j);
        if (ri !== rj) parent[Math.max(ri, rj)] = Math.min(ri, rj);
      }
    }
  }

  const buckets = new Map<number, Prepared[]>();
  for (let i = 0; i < n; i++) {
    const root = find(i);
    const list = buckets.get(root);
    if (list) list.push(items[i]!);
    else buckets.set(root, [items[i]!]);
  }

  const groups: Array<{ group: FindingGroup; rep: Prepared }> = [];
  const singles: GroupableFinding[] = [];
  for (const members of buckets.values()) {
    if (members.length < 2) {
      singles.push(members[0]!.f);
      continue;
    }
    const rep = [...members].sort(byRepresentative)[0]!;
    groups.push({
      rep,
      group: {
        key: `g:${rep.f.id}`,
        representative_finding_id: rep.f.id,
        file: rep.f.file,
        start_line: rep.f.start_line,
        end_line: rep.f.end_line,
        title: rep.f.title,
        severity: rep.f.severity,
        members: members.map((m) => toMember(m.f)),
      },
    });
  }

  groups.sort(
    (a, b) =>
      SEVERITY_RANK[b.group.severity] - SEVERITY_RANK[a.group.severity] ||
      cmp(a.rep.file, b.rep.file) ||
      cmp(a.group.start_line, b.group.start_line) ||
      cmp(a.group.key, b.group.key),
  );

  return { groups: groups.map((g) => g.group), singles };
}
